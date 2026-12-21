//! How hard a film's German is: its words are ranked by wordhoard's German
//! lemma frequency list (v0.1.0, from OpenSubtitles, CC BY-SA 4.0). The API
//! downloads the list on its first start and stores its lemmas in
//! `word_frequencies` and its word forms in `word_forms`, so queries can use
//! the ranks. A film is scored by lexical coverage: the
//! rank a viewer must know up to, to know 95% and 98% of its words.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::{Cursor, Read};
use std::time::Duration;

use diesel::{ExpressionMethods, Insertable, OptionalExtension, QueryDsl, QueryResult};
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::db::DbPool;
use crate::error::AppError;
use crate::schema::film_tracker::{word_forms, word_frequencies};

/// The pinned release. Its checksum makes every start store the same ranks.
const RELEASE_URL: &str =
    "https://github.com/natema/wordhoard/releases/download/v0.1.0/wordhoard-csv-v0.1.0.zip";
const RELEASE_SHA256: &str = "83837efd46241e7226fc6daaa9d0cc81b57bf746434b8c539049c660d98ba761";
const GERMAN_LIST: &str = "wordhoard-de.csv";

/// The release is about 7 MB.
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(120);

/// Rows per `INSERT`, well below PostgreSQL's 65,535 bind parameters.
const BATCH_SIZE: usize = 5_000;

#[derive(Debug, PartialEq, Eq, Insertable)]
#[diesel(table_name = word_frequencies)]
struct WordFrequency {
    lemma: String,
    rank: i32,
}

#[derive(Debug, PartialEq, Eq, Insertable)]
#[diesel(table_name = word_forms)]
struct WordForm {
    form: String,
    rank: i32,
}

/// The list as it is stored: one row per lowercased lemma and per lowercased
/// word form, each with its best rank.
#[derive(Debug)]
struct WordList {
    lemmas: Vec<WordFrequency>,
    forms: Vec<WordForm>,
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
            diesel::insert_into(word_frequencies::table)
                .values(batch)
                .on_conflict_do_nothing()
                .execute(conn)
                .await?;
        }
        for batch in list.forms.chunks(BATCH_SIZE) {
            diesel::insert_into(word_forms::table)
                .values(batch)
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

/// A film's lexical coverage: the ranks a viewer must know up to, to know 95%
/// and 98% of its counted words.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Coverage {
    pub vocabulary_95: i32,
    pub vocabulary_98: i32,
}

/// A counted word: its lowercase lemma and how it is written, lowercased.
#[derive(Clone, Copy, Debug)]
pub struct Word<'a> {
    pub lemma: &'a str,
    pub form: &'a str,
}

/// What scoring a film's words gives: its coverage, and each lemma it counted
/// with the number of times it was counted.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Score {
    pub coverage: Option<Coverage>,
    pub lemmas: BTreeMap<String, i32>,
}

/// Scores counted words, in the order they occur, by their ranks. The
/// distinct lemmas are ranked with one `word_frequencies` query, and the
/// distinct forms with one `word_forms` query.
pub async fn score(conn: &mut AsyncPgConnection, words: &[Word<'_>]) -> QueryResult<Score> {
    if words.is_empty() {
        return Ok(Score::default());
    }
    let lemmas: HashSet<&str> = words.iter().map(|word| word.lemma).collect();
    let lemma_ranks: HashMap<String, i32> = word_frequencies::table
        .filter(word_frequencies::lemma.eq_any(lemmas))
        .select((word_frequencies::lemma, word_frequencies::rank))
        .load(conn)
        .await?
        .into_iter()
        .collect();
    let forms: HashSet<&str> = words.iter().map(|word| word.form).collect();
    let form_ranks: HashMap<String, i32> = word_forms::table
        .filter(word_forms::form.eq_any(forms))
        .select((word_forms::form, word_forms::rank))
        .load(conn)
        .await?
        .into_iter()
        .collect();
    Ok(Score {
        coverage: ranked_coverage(words, &lemma_ranks, &form_ranks),
        lemmas: counted_lemmas(words, &lemma_ranks, &form_ranks),
    })
}

/// The coverage of the words the list can rank. A word it cannot rank,
/// mostly a name, compound, dialect or typo, is left out, so it is neither a
/// covered word nor in the total.
fn ranked_coverage(
    words: &[Word],
    lemma_ranks: &HashMap<String, i32>,
    form_ranks: &HashMap<String, i32>,
) -> Option<Coverage> {
    coverage(
        words
            .iter()
            .filter_map(|word| rank(*word, lemma_ranks, form_ranks)),
    )
}

/// The lemmas of the words the coverage counts, each with how many of them
/// it counts: a word the list cannot rank is left out here too.
fn counted_lemmas(
    words: &[Word],
    lemma_ranks: &HashMap<String, i32>,
    form_ranks: &HashMap<String, i32>,
) -> BTreeMap<String, i32> {
    words
        .iter()
        .filter(|word| rank(**word, lemma_ranks, form_ranks).is_some())
        .fold(BTreeMap::new(), |mut lemmas, word| {
            *lemmas.entry(word.lemma.to_owned()).or_insert(0) += 1;
            lemmas
        })
}

/// A word takes the better of its lemma's rank and its written form's rank,
/// among those the list has, so a rare wrong lemma from spaCy does not
/// outweigh a common form. `None` when the list has neither.
fn rank(
    word: Word,
    lemma_ranks: &HashMap<String, i32>,
    form_ranks: &HashMap<String, i32>,
) -> Option<i32> {
    let lemma_rank = lemma_ranks.get(word.lemma).copied();
    let form_rank = form_ranks.get(word.form).copied();
    lemma_rank.into_iter().chain(form_rank).min()
}

/// Takes one rank per counted word. Each score is the rank at position
/// ⌈p·n⌉ of the sorted ranks: words of that rank or better make up at least
/// the share p of the n words. No words give no score.
fn coverage(ranks: impl Iterator<Item = i32>) -> Option<Coverage> {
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

/// A CEFR level, as wordhoard's frequency calibration estimates it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Cefr {
    A1,
    A2,
    B1,
    B2,
    C1,
    C2,
}

/// The highest 95% score of each level below C2, from wordhoard's frequency
/// bands.
const CEFR_BANDS: [(i32, Cefr); 5] = [
    (1_368, Cefr::A1),
    (2_610, Cefr::A2),
    (4_623, Cefr::B1),
    (9_244, Cefr::B2),
    (18_488, Cefr::C1),
];

impl Cefr {
    /// The 95% scores of this level, from `CEFR_BANDS` so they agree with
    /// `cefr_level`: above the exclusive lower edge (0 for A1) and up to the
    /// inclusive upper edge (`None` for C2).
    pub fn vocabulary_95_range(self) -> (i32, Option<i32>) {
        let band = CEFR_BANDS.iter().position(|(_, level)| *level == self);
        let below = band.unwrap_or(CEFR_BANDS.len()).checked_sub(1);
        (
            below.map_or(0, |below| CEFR_BANDS[below].0),
            band.map(|band| CEFR_BANDS[band].0),
        )
    }
}

/// The level of a film whose 95% score is `vocabulary_95`. 95% coverage is
/// the threshold for adequate comprehension of a film; 98% would put every
/// native film at C1 or C2.
pub fn cefr_level(vocabulary_95: i32) -> Cefr {
    CEFR_BANDS
        .iter()
        .find(|(upper_edge, _)| vocabulary_95 <= *upper_edge)
        .map_or(Cefr::C2, |(_, level)| *level)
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
/// a lemma listed with several parts of speech keeps the smallest rank. Each
/// lowercased word form likewise takes the best rank of the lemmas listing
/// it. The file has no quoted fields. `lemma` and `frequency_rank` are its
/// first and fourth columns, and `forms` is its eighth: `form:tag` entries
/// separated by `;`.
fn parse(csv: &str) -> Result<WordList, String> {
    let mut lines = csv.lines();
    if !lines
        .next()
        .is_some_and(|header| header.starts_with("lemma,pos,gender,frequency_rank,"))
    {
        return Err("wordhoard list lacks its expected header".into());
    }
    let mut lemmas: HashMap<String, i32> = HashMap::new();
    let mut forms: HashMap<String, i32> = HashMap::new();
    for line in lines {
        let fields: Vec<&str> = line.split(',').collect();
        let lemma = fields.first().filter(|lemma| !lemma.is_empty());
        let rank = fields.get(3).and_then(|rank| rank.parse::<i32>().ok());
        let (Some(lemma), Some(rank), Some(entries)) = (lemma, rank, fields.get(7)) else {
            return Err(format!("malformed wordhoard line {line:?}"));
        };
        keep_best(&mut lemmas, lemma, rank);
        for entry in entries.split(';').filter(|_| !entries.is_empty()) {
            match entry.split_once(':') {
                Some((form, tag)) if !form.is_empty() && !tag.contains(':') => {
                    keep_best(&mut forms, form, rank);
                }
                _ => return Err(format!("malformed wordhoard form {entry:?} in {line:?}")),
            }
        }
    }
    Ok(WordList {
        lemmas: lemmas
            .into_iter()
            .map(|(lemma, rank)| WordFrequency { lemma, rank })
            .collect(),
        forms: forms
            .into_iter()
            .map(|(form, rank)| WordForm { form, rank })
            .collect(),
    })
}

fn keep_best(best: &mut HashMap<String, i32>, word: &str, rank: i32) {
    best.entry(word.to_lowercase())
        .and_modify(|best| *best = (*best).min(rank))
        .or_insert(rank);
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEADER: &str =
        "lemma,pos,gender,frequency_rank,frequency_count,cefr_estimate,notes,forms";

    fn lemmas(csv: &str) -> Vec<(String, i32)> {
        let mut lemmas: Vec<_> = parse(csv)
            .unwrap()
            .lemmas
            .into_iter()
            .map(|word| (word.lemma, word.rank))
            .collect();
        lemmas.sort();
        lemmas
    }

    fn forms(csv: &str) -> Vec<(String, i32)> {
        let mut forms: Vec<_> = parse(csv)
            .unwrap()
            .forms
            .into_iter()
            .map(|word| (word.form, word.rank))
            .collect();
        forms.sort();
        forms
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
            lemmas(&csv),
            [("anfangen".into(), 472), ("königreich".into(), 2_959)]
        );
    }

    #[test]
    fn lowercases_lemmas() {
        let csv = format!("{HEADER}\nHaus,NOUN,das,90,1,A1,,\nhaus,VERB,,9000,1,C1,,\n");

        assert_eq!(lemmas(&csv), [("haus".into(), 90)]);
    }

    #[test]
    fn rejects_a_malformed_list() {
        assert!(parse("ich,PRON,,1\n").is_err());
        assert!(parse(&format!("{HEADER}\nich,PRON,,eins,1,A1,,\n")).is_err());
        assert!(parse(&format!("{HEADER}\nich\n")).is_err());
        assert!(parse(&format!("{HEADER}\nich,PRON,,1,1,A1,\n")).is_err());
    }

    #[test]
    fn a_form_takes_the_best_rank_of_the_lemmas_listing_it() {
        let csv = format!(
            "{HEADER}\n\
             denken,VERB,,77,1,A1,,denkt:pres.3sg;gedacht:part.perf\n\
             gedenken,VERB,,5147,1,B2,,gedenkt:pres.3sg;gedacht:part.perf\n"
        );

        assert_eq!(
            forms(&csv),
            [
                ("denkt".into(), 77),
                ("gedacht".into(), 77),
                ("gedenkt".into(), 5_147)
            ]
        );
    }

    #[test]
    fn lowercases_forms() {
        let csv = format!("{HEADER}\nwintergarten,NOUN,der,28317,1,C2,,Wintergarten:surface\n");

        assert_eq!(forms(&csv), [("wintergarten".into(), 28_317)]);
    }

    #[test]
    fn a_lemma_without_forms_has_none() {
        assert_eq!(forms(&format!("{HEADER}\nich,PRON,,1,1,A1,,\n")), []);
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

    fn ranks(words: &[(&str, i32)]) -> HashMap<String, i32> {
        words
            .iter()
            .map(|(word, rank)| ((*word).to_owned(), *rank))
            .collect()
    }

    fn word<'a>(lemma: &'a str, form: &'a str) -> Word<'a> {
        Word { lemma, form }
    }

    #[test]
    fn wrong_lemma_listed_word_form() {
        let lemma_ranks = ranks(&[("haben", 8)]);
        let form_ranks = ranks(&[("hast", 8)]);

        assert_eq!(
            rank(word("hast", "hast"), &lemma_ranks, &form_ranks),
            Some(8)
        );
    }

    #[test]
    fn rare_wrong_lemma_common_word_form() {
        let lemma_ranks = ranks(&[("bin", 50_813), ("sein", 2)]);
        let form_ranks = ranks(&[("bin", 2)]);

        assert_eq!(rank(word("bin", "bin"), &lemma_ranks, &form_ranks), Some(2));
    }

    #[test]
    fn plural_kept_as_its_own_lemma() {
        let lemma_ranks = ranks(&[("rosen", 30_764), ("rose", 3_775)]);
        let form_ranks = ranks(&[("rosen", 3_775)]);

        assert_eq!(
            rank(word("rosen", "rosen"), &lemma_ranks, &form_ranks),
            Some(3_775)
        );
    }

    #[test]
    fn word_form_of_several_lemmas() {
        let csv = format!(
            "{HEADER}\n\
             denken,VERB,,77,1,A1,,gedacht:part.perf\n\
             gedenken,VERB,,5147,1,B2,,gedacht:part.perf\n"
        );
        let form_ranks: HashMap<String, i32> = forms(&csv).into_iter().collect();

        assert_eq!(
            rank(word("gedacht", "gedacht"), &HashMap::new(), &form_ranks),
            Some(77)
        );
    }

    #[test]
    fn lemma_better_than_the_word_form() {
        let lemma_ranks = ranks(&[("rose", 1_465)]);
        let form_ranks = ranks(&[("rosen", 3_775)]);

        assert_eq!(
            rank(word("rose", "rosen"), &lemma_ranks, &form_ranks),
            Some(1_465)
        );
    }

    #[test]
    fn name_the_language_processing_did_not_recognize() {
        let lemma_ranks = ranks(&[("kommen", 50), ("wir", 20), ("gehen", 40)]);
        let form_ranks = ranks(&[("kommt", 50), ("wir", 20), ("gehen", 40)]);
        let counted = [
            word("kommen", "kommt"),
            word("wir", "wir"),
            word("gehen", "gehen"),
        ];
        let with_name = [&[word("hahnbert", "hahnbert")], &counted[..]].concat();

        assert_eq!(rank(with_name[0], &lemma_ranks, &form_ranks), None);
        assert_eq!(
            ranked_coverage(&with_name, &lemma_ranks, &form_ranks),
            ranked_coverage(&counted, &lemma_ranks, &form_ranks)
        );
    }

    #[test]
    fn too_many_words_beyond_the_list() {
        let lemma_ranks = ranks(&[("ich", 1), ("königreich", 2_959), ("verborgen", 7_537)]);
        let words: Vec<Word> = [("ich", 95), ("königreich", 3), ("verborgen", 2)]
            .into_iter()
            .flat_map(|(lemma, count)| std::iter::repeat_n(word(lemma, lemma), count))
            .chain(std::iter::repeat_n(word("hahnbert", "hahnbert"), 10))
            .collect();

        assert_eq!(
            ranked_coverage(&words, &lemma_ranks, &HashMap::new()),
            scores(1, 2_959)
        );
    }

    #[test]
    fn only_unknown_words_give_no_coverage() {
        let words = [word("hahnbert", "hahnbert")];

        assert_eq!(
            ranked_coverage(&words, &ranks(&[("ich", 1)]), &ranks(&[("ich", 1)])),
            None
        );
    }

    fn lemma_counts(counts: &[(&str, i32)]) -> BTreeMap<String, i32> {
        counts
            .iter()
            .map(|(lemma, count)| ((*lemma).to_owned(), *count))
            .collect()
    }

    #[test]
    fn counts_each_lemma_however_it_is_written() {
        let lemma_ranks = ranks(&[("wir", 20), ("gehen", 40), ("nach", 30), ("haus", 90)]);
        let words = [
            word("wir", "wir"),
            word("gehen", "gingen"),
            word("nach", "nach"),
            word("haus", "hause"),
            word("wir", "wir"),
            word("gehen", "gehen"),
        ];

        assert_eq!(
            counted_lemmas(&words, &lemma_ranks, &HashMap::new()),
            lemma_counts(&[("gehen", 2), ("haus", 1), ("nach", 1), ("wir", 2)])
        );
    }

    #[test]
    fn counts_no_lemma_the_list_cannot_rank() {
        let lemma_ranks = ranks(&[("kommen", 50), ("uhr", 300), ("um", 25)]);
        let words = [
            word("hahnbert", "hahnbert"),
            word("kommen", "kommt"),
            word("kommen", "kommt"),
            word("um", "um"),
            word("uhr", "uhr"),
        ];

        assert_eq!(
            counted_lemmas(&words, &lemma_ranks, &HashMap::new()),
            lemma_counts(&[("kommen", 2), ("uhr", 1), ("um", 1)])
        );
    }

    #[test]
    fn counts_a_lemma_ranked_only_by_its_written_form() {
        let form_ranks = ranks(&[("hast", 8)]);

        assert_eq!(
            counted_lemmas(&[word("hast", "hast")], &HashMap::new(), &form_ranks),
            lemma_counts(&[("hast", 1)])
        );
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
    fn a_single_word_covers_itself() {
        assert_eq!(coverage([42].into_iter()), scores(42, 42));
    }

    #[test]
    fn no_words_give_no_coverage() {
        assert_eq!(coverage(std::iter::empty()), None);
    }

    #[test]
    fn score_inside_a_band() {
        assert_eq!(cefr_level(3_900), Cefr::B1);
    }

    #[test]
    fn score_on_a_bands_upper_edge() {
        assert_eq!(cefr_level(2_610), Cefr::A2);
        assert_eq!(cefr_level(2_611), Cefr::B1);
    }

    #[test]
    fn score_above_the_last_band() {
        assert_eq!(cefr_level(20_000), Cefr::C2);
    }

    #[test]
    fn each_levels_score_range_derives_that_level() {
        for level in [Cefr::A1, Cefr::A2, Cefr::B1, Cefr::B2, Cefr::C1, Cefr::C2] {
            let (lower_edge, upper_edge) = level.vocabulary_95_range();

            assert_eq!(cefr_level(lower_edge + 1), level, "{level:?} lower edge");
            if let Some(upper_edge) = upper_edge {
                assert_eq!(cefr_level(upper_edge), level, "{level:?} upper edge");
                assert_ne!(
                    cefr_level(upper_edge + 1),
                    level,
                    "{level:?} past its range"
                );
            }
        }
    }

    #[test]
    fn only_c2_is_open_ended() {
        assert_eq!(Cefr::A1.vocabulary_95_range(), (0, Some(1_368)));
        assert_eq!(Cefr::C2.vocabulary_95_range(), (18_488, None));
    }
}
