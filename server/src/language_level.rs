//! How hard a film's German is: its words are ranked by wordhoard's German
//! lemma frequency list (v0.1.0, from OpenSubtitles, CC BY-SA 4.0). The API
//! downloads the list on its first start and stores it in `word_frequencies`,
//! so queries can use the ranks. A film is scored by lexical coverage: the
//! rank a viewer must know up to, to know 95% and 98% of its words.

use std::collections::{HashMap, HashSet};
use std::io::{Cursor, Read};
use std::time::Duration;

use diesel::{ExpressionMethods, Insertable, OptionalExtension, QueryDsl, QueryResult};
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};
use sha2::{Digest, Sha256};

use crate::db::DbPool;
use crate::error::AppError;
use crate::schema::film_tracker::word_frequencies;

/// The pinned release. Its checksum makes every start store the same ranks.
const RELEASE_URL: &str =
    "https://github.com/natema/wordhoard/releases/download/v0.1.0/wordhoard-csv-v0.1.0.zip";
const RELEASE_SHA256: &str = "83837efd46241e7226fc6daaa9d0cc81b57bf746434b8c539049c660d98ba761";
const GERMAN_LIST: &str = "wordhoard-de.csv";

/// The release is about 7 MB.
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(120);

/// The rank of a lemma the list does not contain: below its last lemma.
pub const BEYOND_LIST: i32 = 69_878;

/// Rows per `INSERT`, well below PostgreSQL's 65,535 bind parameters.
const BATCH_SIZE: usize = 5_000;

#[derive(Debug, PartialEq, Eq, Insertable)]
#[diesel(table_name = word_frequencies)]
struct WordFrequency {
    lemma: String,
    rank: i32,
}

/// Stores the list when `word_frequencies` is empty, and leaves a stored list
/// unchanged. Replicas starting together are harmless: a row another one
/// inserted is skipped.
pub async fn load(pool: &DbPool) -> Result<(), AppError> {
    let mut conn = pool.get().await?;
    let conn: &mut AsyncPgConnection = &mut conn;
    let stored = word_frequencies::table
        .select(word_frequencies::lemma)
        .first::<String>(conn)
        .await
        .optional()?
        .is_some();
    if stored {
        return Ok(());
    }

    let release = download().await?;
    let list =
        tokio::task::spawn_blocking(move || german_list(&release).and_then(|csv| best_ranks(&csv)))
            .await?
            .map_err(AppError::internal)?;
    if list.iter().map(|word| word.rank).max() != Some(BEYOND_LIST - 1) {
        return Err(AppError::internal(
            "the word frequency list does not end just above BEYOND_LIST",
        ));
    }

    conn.transaction(async |conn| {
        for batch in list.chunks(BATCH_SIZE) {
            diesel::insert_into(word_frequencies::table)
                .values(batch)
                .on_conflict_do_nothing()
                .execute(conn)
                .await?;
        }
        Ok::<_, diesel::result::Error>(())
    })
    .await?;
    tracing::info!(lemmas = list.len(), "stored the word frequency list");
    Ok(())
}

/// A film's lexical coverage: the ranks a viewer must know up to, to know 95%
/// and 98% of its counted words.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Coverage {
    pub vocabulary_95: i32,
    pub vocabulary_98: i32,
}

/// Scores counted words, given as lemmas in the order they occur, by their
/// ranks in `word_frequencies`. A lemma the list lacks ranks `BEYOND_LIST`.
/// The distinct lemmas are ranked with one query.
pub async fn score(conn: &mut AsyncPgConnection, lemmas: &[&str]) -> QueryResult<Option<Coverage>> {
    let distinct: Vec<&str> = lemmas
        .iter()
        .copied()
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    let ranks: HashMap<String, i32> = word_frequencies::table
        .filter(word_frequencies::lemma.eq_any(&distinct))
        .select((word_frequencies::lemma, word_frequencies::rank))
        .load(conn)
        .await?
        .into_iter()
        .collect();
    Ok(coverage(lemmas.iter().map(|lemma| {
        ranks.get(*lemma).copied().unwrap_or(BEYOND_LIST)
    })))
}

/// Takes one rank per counted word. Each score is the rank at position
/// ⌈p·n⌉ of the sorted ranks: words of that rank or better make up at least
/// the share p of the n words. No words give no score.
pub fn coverage(ranks: impl Iterator<Item = i32>) -> Option<Coverage> {
    let mut ranks: Vec<i32> = ranks.collect();
    if ranks.is_empty() {
        return None;
    }
    ranks.sort_unstable();
    let at_percent = |percent: usize| ranks[(ranks.len() * percent).div_ceil(100) - 1];
    Some(Coverage {
        vocabulary_95: at_percent(95),
        vocabulary_98: at_percent(98),
    })
}

async fn download() -> Result<Vec<u8>, AppError> {
    let response = reqwest::Client::builder()
        .timeout(DOWNLOAD_TIMEOUT)
        .build()
        .map_err(AppError::internal)?
        .get(RELEASE_URL)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(AppError::unavailable)?;
    let bytes = response.bytes().await.map_err(AppError::unavailable)?;
    Ok(bytes.to_vec())
}

/// The German CSV from the release zip, once its checksum matches the pin.
fn german_list(release: &[u8]) -> Result<String, String> {
    let digest: String = Sha256::digest(release)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    if digest != RELEASE_SHA256 {
        return Err(format!(
            "wordhoard release has SHA-256 {digest}, expected {RELEASE_SHA256}"
        ));
    }
    let mut archive = zip::ZipArchive::new(Cursor::new(release)).map_err(|e| e.to_string())?;
    let mut csv = String::new();
    archive
        .by_name(GERMAN_LIST)
        .map_err(|e| e.to_string())?
        .read_to_string(&mut csv)
        .map_err(|e| e.to_string())?;
    Ok(csv)
}

/// One row per lowercased lemma with its best rank, as wordhoard numbers it:
/// a lemma listed with several parts of speech keeps the smallest rank. The
/// file has no quoted fields, and `lemma` and `frequency_rank` are its first
/// and fourth columns.
fn best_ranks(csv: &str) -> Result<Vec<WordFrequency>, String> {
    let mut lines = csv.lines();
    if !lines
        .next()
        .is_some_and(|header| header.starts_with("lemma,pos,gender,frequency_rank,"))
    {
        return Err("wordhoard list lacks its expected header".into());
    }
    let mut best: HashMap<String, i32> = HashMap::new();
    for line in lines {
        let mut fields = line.split(',');
        let lemma = fields.next().filter(|lemma| !lemma.is_empty());
        let rank = fields.nth(2).and_then(|rank| rank.parse::<i32>().ok());
        let (Some(lemma), Some(rank)) = (lemma, rank) else {
            return Err(format!("malformed wordhoard line {line:?}"));
        };
        best.entry(lemma.to_lowercase())
            .and_modify(|best| *best = (*best).min(rank))
            .or_insert(rank);
    }
    Ok(best
        .into_iter()
        .map(|(lemma, rank)| WordFrequency { lemma, rank })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEADER: &str =
        "lemma,pos,gender,frequency_rank,frequency_count,cefr_estimate,notes,forms";

    fn sorted(mut list: Vec<WordFrequency>) -> Vec<(String, i32)> {
        list.sort_by(|a, b| a.lemma.cmp(&b.lemma));
        list.into_iter()
            .map(|word| (word.lemma, word.rank))
            .collect()
    }

    #[test]
    fn keeps_the_best_rank_of_a_lemma_with_several_parts_of_speech() {
        let csv = format!(
            "{HEADER}\r\n\
             anfangen,VERB,,472,28674,A1,cefr:anchor,anfängt:pres.3sg;anfing:surface\r\n\
             anfangen,NOUN,der,6041,1071,A1,cefr:anchor;gen:spacy,anfänger:surface\r\n\
             königreich,NOUN,das,2959,4210,B1,,königreichs:surface\r\n"
        );

        assert_eq!(
            sorted(best_ranks(&csv).unwrap()),
            [("anfangen".into(), 472), ("königreich".into(), 2_959)]
        );
    }

    #[test]
    fn lowercases_lemmas() {
        let csv = format!("{HEADER}\nHaus,NOUN,das,90,1,A1,,\nhaus,VERB,,9000,1,C1,,\n");

        assert_eq!(sorted(best_ranks(&csv).unwrap()), [("haus".into(), 90)]);
    }

    #[test]
    fn rejects_a_malformed_list() {
        assert!(best_ranks("ich,PRON,,1\n").is_err());
        assert!(best_ranks(&format!("{HEADER}\nich,PRON,,eins,1,A1,,\n")).is_err());
        assert!(best_ranks(&format!("{HEADER}\nich\n")).is_err());
    }

    #[test]
    fn rejects_a_release_other_than_the_pinned_one() {
        assert!(german_list(b"not the release").is_err());
    }

    fn scores(vocabulary_95: i32, vocabulary_98: i32) -> Option<Coverage> {
        Some(Coverage {
            vocabulary_95,
            vocabulary_98,
        })
    }

    #[test]
    fn coverage_is_the_rank_reaching_95_and_98_percent_of_the_words() {
        let ranks = [7_537, 2_959, 1]
            .into_iter()
            .zip([2, 3, 95])
            .flat_map(|(rank, count)| std::iter::repeat_n(rank, count));

        assert_eq!(coverage(ranks), scores(1, 2_959));
    }

    #[test]
    fn coverage_needing_words_beyond_the_list_is_beyond_the_list() {
        let ranks = std::iter::repeat_n(1, 97).chain(std::iter::repeat_n(BEYOND_LIST, 3));

        assert_eq!(coverage(ranks), scores(1, BEYOND_LIST));
    }

    #[test]
    fn a_single_word_covers_itself() {
        assert_eq!(coverage([42].into_iter()), scores(42, 42));
    }

    #[test]
    fn no_words_give_no_coverage() {
        assert_eq!(coverage(std::iter::empty()), None);
    }
}
