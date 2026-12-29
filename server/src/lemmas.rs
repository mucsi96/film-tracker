//! Client for OpenAI, whose model gives the words of subtitle sentences in
//! dictionary form. The sentences go out in numbered batches, all at once, and
//! every answer is checked to cover each of its sentences exactly once.
//! Nothing but the sentences is sent.

use std::ops::Range;
use std::time::Duration;

use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use tokio::task::{JoinError, JoinSet};
use unicode_normalization::UnicodeNormalization;
use url::Url;

/// The prompt was tested with this model. Run the ignored test below before
/// changing either.
const MODEL: &str = "gpt-6.2-sol";
const PROMPT: &str = include_str!("lemma-prompt.txt");

/// How many sentences one request asks about at most.
const BATCH_SIZE: usize = 50;

/// How many words the sentences of one request have at most. An answer takes
/// longer the more words it has, and 1,000 words take the whole budget.
const BATCH_WORDS: usize = 400;

#[derive(Debug, thiserror::Error)]
pub enum LemmasError {
    #[error("OpenAI did not answer within {} s", Lemmas::BUDGET.as_secs())]
    Timeout,
    #[error("OpenAI request failed: {0}")]
    Request(#[from] reqwest::Error),
    #[error("OpenAI's answer cannot be used: {0}")]
    Answer(#[from] AnswerError),
    #[error("a request's task failed: {0}")]
    Task(#[from] JoinError),
}

impl LemmasError {
    /// Whether the same request may succeed when it is sent again: not when
    /// OpenAI refused it, such as for an invalid key.
    fn is_temporary(&self) -> bool {
        match self {
            Self::Request(error) => error.status().is_none_or(|status| {
                status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS
            }),
            Self::Answer(_) => true,
            Self::Timeout | Self::Task(_) => false,
        }
    }
}

#[derive(Clone)]
pub struct Lemmas {
    http: reqwest::Client,
    responses_url: Url,
    /// It never leaves the server and is never logged.
    api_key: String,
}

impl Lemmas {
    /// All requests for a film, repeated ones included, give up after this.
    /// Chrome stops the extension's service worker when a capture takes 30 s
    /// to answer, so waiting longer would not help.
    const BUDGET: Duration = Duration::from_secs(20);

    pub fn new(base_url: &Url, api_key: String) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: reqwest::Client::builder().build()?,
            responses_url: base_url
                .join("v1/responses")
                .expect("a path joins any base URL"),
            api_key,
        })
    }

    /// The counted words of each sentence as lowercase lemmas, in order, with
    /// repeats: no names, numbers or interjections, separable verbs rejoined.
    /// Each sentence is one line of text.
    pub async fn of_sentences(&self, sentences: &[&str]) -> Result<Vec<Vec<String>>, LemmasError> {
        tokio::time::timeout(Self::BUDGET, self.ask_about_all(batches(sentences)))
            .await
            .map_err(|_| LemmasError::Timeout)?
    }

    /// Asks about every batch at once. The first failure cancels the others.
    async fn ask_about_all(&self, batches: Vec<Batch>) -> Result<Vec<Vec<String>>, LemmasError> {
        let mut requests = JoinSet::new();
        for batch in batches {
            let client = self.clone();
            requests.spawn(async move {
                let lemmas = client.ask_up_to_twice(&batch).await?;
                Ok::<_, LemmasError>((batch.numbers.start, lemmas))
            });
        }
        let mut answers = Vec::with_capacity(requests.len());
        while let Some(answer) = requests.join_next().await {
            answers.push(answer??);
        }
        answers.sort_by_key(|(first_number, _)| *first_number);
        Ok(answers.into_iter().flat_map(|(_, lemmas)| lemmas).collect())
    }

    async fn ask_up_to_twice(&self, batch: &Batch) -> Result<Vec<Vec<String>>, LemmasError> {
        match self.ask(batch).await {
            Err(error) if error.is_temporary() => {
                tracing::warn!(%error, sentences = ?batch.numbers, "asking for lemmas again");
                self.ask(batch).await
            }
            result => result,
        }
    }

    async fn ask(&self, batch: &Batch) -> Result<Vec<Vec<String>>, LemmasError> {
        let response: Response = self
            .http
            .post(self.responses_url.clone())
            .bearer_auth(&self.api_key)
            .json(&Request {
                model: MODEL,
                instructions: PROMPT,
                input: &batch.input,
                reasoning: Reasoning { effort: "low" },
                store: false,
            })
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        Ok(read_answer(&response.text()?, batch.numbers.clone())?)
    }
}

/// A request to OpenAI's Responses API.
#[derive(Serialize)]
struct Request<'a> {
    model: &'a str,
    instructions: &'a str,
    input: &'a str,
    reasoning: Reasoning<'a>,
    /// Tells OpenAI whether to keep the request and its answer.
    store: bool,
}

#[derive(Serialize)]
struct Reasoning<'a> {
    effort: &'a str,
}

#[derive(Deserialize)]
struct Response {
    status: String,
    output: Vec<OutputItem>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum OutputItem {
    Message {
        content: Vec<MessagePart>,
    },
    /// Such as the model's reasoning.
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum MessagePart {
    OutputText {
        text: String,
    },
    #[serde(other)]
    Other,
}

impl Response {
    fn text(self) -> Result<String, AnswerError> {
        if self.status != "completed" {
            return Err(AnswerError::Incomplete);
        }
        Ok(self
            .output
            .into_iter()
            .flat_map(|item| match item {
                OutputItem::Message { content } => content,
                OutputItem::Other => vec![],
            })
            .map(|part| match part {
                MessagePart::OutputText { text } => text,
                MessagePart::Other => String::new(),
            })
            .collect())
    }
}

/// The sentences of one request: their numbers in the film, and the input that
/// lists them, one `<number>: <text>` line each.
#[derive(Debug, PartialEq, Eq)]
struct Batch {
    numbers: Range<usize>,
    input: String,
}

/// Why an answer cannot be used. Without its text, which holds subtitle words.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum AnswerError {
    #[error("the answer was cut off")]
    Incomplete,
    #[error("the answer has a line without a sentence number")]
    Unnumbered,
    #[error("the answer has sentence {0}, which it was not asked about")]
    Unknown(usize),
    #[error("the answer has sentence {0} twice")]
    Doubled(usize),
    #[error("the answer leaves out sentence {0}")]
    Missing(usize),
}

/// The sentences in batches, numbered from 1 through the film. A batch ends at
/// `BATCH_SIZE` sentences, or before the sentence that would take it over
/// `BATCH_WORDS` words.
fn batches(sentences: &[&str]) -> Vec<Batch> {
    let mut batches: Vec<Batch> = Vec::new();
    let mut batch_words = 0;
    for (number, sentence) in (1..).zip(sentences) {
        let words = sentence.split_whitespace().count();
        match batches.last_mut() {
            Some(batch)
                if batch.numbers.len() < BATCH_SIZE && batch_words + words <= BATCH_WORDS =>
            {
                batch.numbers.end += 1;
                batch.input += &format!("\n{number}: {sentence}");
                batch_words += words;
            }
            _ => {
                batches.push(Batch {
                    numbers: number..number + 1,
                    input: format!("{number}: {sentence}"),
                });
                batch_words = words;
            }
        }
    }
    batches
}

/// The words of the sentences `numbers`, in order, from an answer with one
/// `<number>: <words>` line for each of them.
fn read_answer(answer: &str, numbers: Range<usize>) -> Result<Vec<Vec<String>>, AnswerError> {
    let answer = normalized(answer);
    let mut sentences: Vec<Option<Vec<String>>> = vec![None; numbers.len()];
    for line in answer.lines().filter(|line| !line.trim().is_empty()) {
        let (number, words) = line.split_once(':').ok_or(AnswerError::Unnumbered)?;
        let number: usize = number.trim().parse().map_err(|_| AnswerError::Unnumbered)?;
        if !numbers.contains(&number) {
            return Err(AnswerError::Unknown(number));
        }
        let words = words.split_whitespace().map(str::to_owned).collect();
        if sentences[number - numbers.start].replace(words).is_some() {
            return Err(AnswerError::Doubled(number));
        }
    }
    numbers
        .zip(sentences)
        .map(|(number, words)| words.ok_or(AnswerError::Missing(number)))
        .collect()
}

/// Lowercase, in Unicode NFC and without invisible characters, so that equal
/// words are equal strings.
fn normalized(answer: &str) -> String {
    answer
        .chars()
        .filter(|&char| !is_invisible(char))
        .nfc()
        .collect::<String>()
        .to_lowercase()
}

/// Soft hyphens, zero-width characters, direction marks and byte order marks.
fn is_invisible(char: char) -> bool {
    matches!(
        char,
        '\u{ad}'
            | '\u{200b}'..='\u{200f}'
            | '\u{202a}'..='\u{202e}'
            | '\u{2060}'..='\u{2064}'
            | '\u{feff}'
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_the_sentences_through_the_film() {
        let sentences = vec!["Wir gehen."; 120];

        let batches = batches(&sentences);

        let numbers: Vec<_> = batches.iter().map(|batch| batch.numbers.clone()).collect();
        assert_eq!(numbers, [1..51, 51..101, 101..121]);
        assert!(batches[1].input.starts_with("51: Wir gehen.\n52: "));
        assert_eq!(batches[2].input.lines().count(), 20);
        assert_eq!(batches[2].input.lines().last(), Some("120: Wir gehen."));
    }

    #[test]
    fn starts_a_batch_before_it_has_too_many_words() {
        let long = "wort ".repeat(150);
        let too_long = "wort ".repeat(500);

        let batches = batches(&[&long, &long, &long, &too_long, "Ja."]);

        let numbers: Vec<_> = batches.into_iter().map(|batch| batch.numbers).collect();
        assert_eq!(numbers, [1..3, 3..4, 4..5, 5..6]);
    }

    #[test]
    fn has_no_batch_without_sentences() {
        assert_eq!(batches(&[]), []);
    }

    fn words(words: &[&str]) -> Vec<String> {
        words.iter().map(|&word| word.to_owned()).collect()
    }

    #[test]
    fn reads_the_words_of_each_sentence() {
        assert_eq!(
            read_answer("51: haben du zeit\n52: wir gehen\n", 51..53),
            Ok(vec![
                words(&["haben", "du", "zeit"]),
                words(&["wir", "gehen"])
            ])
        );
    }

    #[test]
    fn puts_the_sentences_in_order() {
        assert_eq!(
            read_answer("2: gehen\n1: haben", 1..3),
            Ok(vec![words(&["haben"]), words(&["gehen"])])
        );
    }

    #[test]
    fn reads_a_sentence_without_counted_words() {
        assert_eq!(
            read_answer("1:\n2: gehen\n3: ", 1..4),
            Ok(vec![vec![], words(&["gehen"]), vec![]])
        );
    }

    #[test]
    fn normalizes_the_words() {
        // A soft hyphen, a zero-width space, a byte order mark, an "ö" of two
        // characters, a no-break space and capitals.
        assert_eq!(
            read_answer(
                "\u{feff}1: winter\u{ad}garten \u{200b}scho\u{308}n\u{a0}Übung",
                1..2
            ),
            Ok(vec![words(&["wintergarten", "schön", "übung"])])
        );
    }

    #[test]
    fn rejects_an_answer_that_does_not_cover_each_sentence_once() {
        let cases = [
            ("1: haben\n3: gehen", AnswerError::Missing(2)),
            ("1: haben\n2: gehen", AnswerError::Missing(3)),
            ("1: haben\n1: du\n2: gehen\n3:", AnswerError::Doubled(1)),
            ("1: haben\n2: gehen\n3:\n4: du", AnswerError::Unknown(4)),
            ("0: haben\n1: gehen\n2:\n3:", AnswerError::Unknown(0)),
            ("Gerne!\n1: haben\n2:\n3:", AnswerError::Unnumbered),
            ("Hier: haben\n1:\n2:\n3:", AnswerError::Unnumbered),
            ("", AnswerError::Missing(1)),
        ];

        for (answer, error) in cases {
            assert_eq!(read_answer(answer, 1..4), Err(error), "{answer:?}");
        }
    }

    /// Checks the model and the prompt against the scenarios of the
    /// `film-words` spec that only test language. The README says how to run it.
    #[tokio::test]
    #[ignore = "asks the real model, with the key in OPENAI_API_KEY"]
    async fn the_model_gives_the_words_of_the_spec() {
        let cases = [
            ("Wir gingen nach Hause.", "wir gehen nach haus"),
            ("Er fängt gerade an.", "er anfangen gerade"),
            ("Hahnbert kommt.", "kommen"),
            ("Anna kommt um 8 Uhr!", "kommen um uhr"),
            ("Frau Winter ist krank.", "frau sein krank"),
            ("Äh, hm, ich weiß nicht.", "ich wissen nicht"),
            ("Danke, ja.", "danke ja"),
            ("Wie geht's?", "wie gehen"),
            ("Der Drachenkönig schläft.", "der drachenkönig schlafen"),
            (
                "Hast du die Rosen im Wintergarten gegossen?",
                "haben du der rose in wintergarten gießen",
            ),
            ("Nimm das Schwert!", "nehmen der schwert"),
            ("Nach der Heirat ging sie.", "nach der heirat gehen sie"),
            ("Willst du mich heiraten?", "wollen du ich heiraten"),
            ("Du siehst toll aus.", "du aussehen toll"),
            ("Ein bisschen Stress.", "ein bisschen stress"),
            ("Das ist das schönste Haus.", "der sein der schön haus"),
            ("Er hilft mir.", "er helfen ich"),
        ];
        let api_key = std::env::var("OPENAI_API_KEY").expect("OPENAI_API_KEY is set");
        let base_url = Url::parse("https://api.openai.com").unwrap();
        let sentences = cases.map(|(sentence, _)| sentence);

        let lemmas = Lemmas::new(&base_url, api_key)
            .unwrap()
            .of_sentences(&sentences)
            .await
            .unwrap();

        // Films count words, so their order within a sentence does not matter.
        let sorted = |mut words: Vec<String>| {
            words.sort();
            words.join(" ")
        };
        let given: Vec<_> = sentences
            .into_iter()
            .zip(lemmas.into_iter().map(sorted))
            .collect();
        let expected = cases.map(|(sentence, lemmas)| {
            let words = lemmas.split(' ').map(str::to_owned).collect();
            (sentence, sorted(words))
        });
        assert_eq!(given, expected);
    }
}
