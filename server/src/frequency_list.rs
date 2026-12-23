//! Which words of a film count: those on wordhoard's German lemma frequency
//! list (v0.1.0, from OpenSubtitles, CC BY-SA 4.0). The API downloads the
//! list on its first start and stores its lemmas in `word_frequencies` and
//! its word forms in `word_forms`.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::io::{Cursor, Read};
use std::time::Duration;

use diesel::{ExpressionMethods, OptionalExtension, QueryDsl, QueryResult};
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};
use sha2::{Digest, Sha256};

use crate::db::DbPool;
use crate::error::AppError;
use crate::schema::film_tracker::{word_forms, word_frequencies};

/// The pinned release. Its checksum makes every start store the same list.
const RELEASE_URL: &str =
    "https://github.com/natema/wordhoard/releases/download/v0.1.0/wordhoard-csv-v0.1.0.zip";
const RELEASE_SHA256: &str = "83837efd46241e7226fc6daaa9d0cc81b57bf746434b8c539049c660d98ba761";
const GERMAN_LIST: &str = "wordhoard-de.csv";

/// The release is about 7 MB.
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(120);

/// Rows per `INSERT`, well below PostgreSQL's 65,535 bind parameters.
const BATCH_SIZE: usize = 5_000;

/// The list as it is stored: its lowercased lemmas and its lowercased word
/// forms, each once and in order.
#[derive(Debug)]
struct WordList {
    lemmas: Vec<String>,
    forms: Vec<String>,
}

/// Stores the list when `word_frequencies` or `word_forms` is empty, and
/// leaves what is stored unchanged: a row already there is skipped. So a
/// database stored before word forms existed gets only the forms, and
/// replicas starting together are harmless.
pub async fn load(pool: &DbPool) -> Result<(), AppError> {
    let mut conn = pool.get().await?;
    let conn: &mut AsyncPgConnection = &mut conn;
    let lemmas_stored = word_frequencies::table
        .select(word_frequencies::lemma)
        .first::<String>(conn)
        .await
        .optional()?
        .is_some();
    let forms_stored = word_forms::table
        .select(word_forms::form)
        .first::<String>(conn)
        .await
        .optional()?
        .is_some();
    if lemmas_stored && forms_stored {
        return Ok(());
    }

    let release = download().await?;
    let list =
        tokio::task::spawn_blocking(move || german_list(&release).and_then(|csv| parse(&csv)))
            .await?
            .map_err(AppError::internal)?;

    conn.transaction(async |conn| {
        for batch in list.lemmas.chunks(BATCH_SIZE) {
            let rows: Vec<_> = batch
                .iter()
                .map(|lemma| word_frequencies::lemma.eq(lemma))
                .collect();
            diesel::insert_into(word_frequencies::table)
                .values(rows)
                .on_conflict_do_nothing()
                .execute(conn)
                .await?;
        }
        for batch in list.forms.chunks(BATCH_SIZE) {
            let rows: Vec<_> = batch.iter().map(|form| word_forms::form.eq(form)).collect();
            diesel::insert_into(word_forms::table)
                .values(rows)
                .on_conflict_do_nothing()
                .execute(conn)
                .await?;
        }
        Ok::<_, diesel::result::Error>(())
    })
    .await?;
    tracing::info!(
        lemmas = list.lemmas.len(),
        forms = list.forms.len(),
        "stored the word frequency list"
    );
    Ok(())
}

/// A word of the subtitles: its lowercase lemma and how it is written, lowercased.
#[derive(Clone, Copy, Debug)]
pub struct Word<'a> {
    pub lemma: &'a str,
    pub form: &'a str,
}

/// The lemmas of the words that count, each with how many times it is
/// counted. A word counts when the list has its lemma or its written form;
/// one it lacks is mostly a name, compound, dialect or typo. The distinct
/// lemmas are looked up with one `word_frequencies` query, and the distinct
/// forms with one `word_forms` query.
pub async fn counted_lemmas(
    conn: &mut AsyncPgConnection,
    words: &[Word<'_>],
) -> QueryResult<BTreeMap<String, i32>> {
    if words.is_empty() {
        return Ok(BTreeMap::new());
    }
    let lemmas: HashSet<&str> = words.iter().map(|word| word.lemma).collect();
    let listed_lemmas: HashSet<String> = word_frequencies::table
        .filter(word_frequencies::lemma.eq_any(lemmas))
        .select(word_frequencies::lemma)
        .load::<String>(conn)
        .await?
        .into_iter()
        .collect();
    let forms: HashSet<&str> = words.iter().map(|word| word.form).collect();
    let listed_forms: HashSet<String> = word_forms::table
        .filter(word_forms::form.eq_any(forms))
        .select(word_forms::form)
        .load::<String>(conn)
        .await?
        .into_iter()
        .collect();
    Ok(words
        .iter()
        .filter(|word| listed_lemmas.contains(word.lemma) || listed_forms.contains(word.form))
        .fold(BTreeMap::new(), |mut counted, word| {
            *counted.entry(word.lemma.to_owned()).or_insert(0) += 1;
            counted
        }))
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

/// The lowercased lemmas and word forms of the list, each once: a lemma is
/// listed once per part of speech, and a form by every lemma it belongs to.
/// The file has no quoted fields. `lemma` is its first column and `forms` its
/// eighth: `form:tag` entries separated by `;`.
fn parse(csv: &str) -> Result<WordList, String> {
    let mut lines = csv.lines();
    if !lines
        .next()
        .is_some_and(|header| header.starts_with("lemma,pos,gender,frequency_rank,"))
    {
        return Err("wordhoard list lacks its expected header".into());
    }
    let mut lemmas = BTreeSet::new();
    let mut forms = BTreeSet::new();
    for line in lines {
        let fields: Vec<&str> = line.split(',').collect();
        let lemma = fields.first().filter(|lemma| !lemma.is_empty());
        let (Some(lemma), Some(entries)) = (lemma, fields.get(7)) else {
            return Err(format!("malformed wordhoard line {line:?}"));
        };
        lemmas.insert(lemma.to_lowercase());
        for entry in entries.split(';').filter(|_| !entries.is_empty()) {
            match entry.split_once(':') {
                Some((form, tag)) if !form.is_empty() && !tag.contains(':') => {
                    forms.insert(form.to_lowercase());
                }
                _ => return Err(format!("malformed wordhoard form {entry:?} in {line:?}")),
            }
        }
    }
    Ok(WordList {
        lemmas: lemmas.into_iter().collect(),
        forms: forms.into_iter().collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEADER: &str =
        "lemma,pos,gender,frequency_rank,frequency_count,cefr_estimate,notes,forms";

    #[test]
    fn stores_a_lemma_with_several_parts_of_speech_once() {
        let csv = format!(
            "{HEADER}\r\n\
             anfangen,VERB,,472,28674,A1,cefr:anchor,anfängt:pres.3sg;anfing:surface\r\n\
             anfangen,NOUN,der,6041,1071,A1,cefr:anchor;gen:spacy,anfänger:surface\r\n\
             königreich,NOUN,das,2959,4210,B1,,königreichs:surface\r\n"
        );

        assert_eq!(parse(&csv).unwrap().lemmas, ["anfangen", "königreich"]);
    }

    #[test]
    fn lowercases_lemmas() {
        let csv = format!("{HEADER}\nHaus,NOUN,das,90,1,A1,,\nhaus,VERB,,9000,1,C1,,\n");

        assert_eq!(parse(&csv).unwrap().lemmas, ["haus"]);
    }

    #[test]
    fn rejects_a_malformed_list() {
        assert!(parse("ich,PRON,,1\n").is_err());
        assert!(parse(&format!("{HEADER}\n,PRON,,1,1,A1,,\n")).is_err());
        assert!(parse(&format!("{HEADER}\nich\n")).is_err());
        assert!(parse(&format!("{HEADER}\nich,PRON,,1,1,A1,\n")).is_err());
    }

    #[test]
    fn stores_a_form_listed_by_several_lemmas_once() {
        let csv = format!(
            "{HEADER}\n\
             denken,VERB,,77,1,A1,,denkt:pres.3sg;gedacht:part.perf\n\
             gedenken,VERB,,5147,1,B2,,gedenkt:pres.3sg;gedacht:part.perf\n"
        );

        assert_eq!(parse(&csv).unwrap().forms, ["denkt", "gedacht", "gedenkt"]);
    }

    #[test]
    fn lowercases_forms() {
        let csv = format!("{HEADER}\nwintergarten,NOUN,der,28317,1,C2,,Wintergarten:surface\n");

        assert_eq!(parse(&csv).unwrap().forms, ["wintergarten"]);
    }

    #[test]
    fn a_lemma_without_forms_has_none() {
        assert!(
            parse(&format!("{HEADER}\nich,PRON,,1,1,A1,,\n"))
                .unwrap()
                .forms
                .is_empty()
        );
    }

    #[test]
    fn rejects_a_malformed_form_entry() {
        for entries in [
            "hast",
            ":pres.2sg",
            "hast:pres:2sg",
            "hast:pres.2sg;;hatte:surface",
        ] {
            let csv = format!("{HEADER}\nhaben,VERB,,8,1,A1,,{entries}\n");
            assert!(parse(&csv).is_err(), "{entries:?} was accepted");
        }
    }

    #[test]
    fn rejects_a_release_other_than_the_pinned_one() {
        assert!(german_list(b"not the release").is_err());
    }
}
