//! Client for the NLP service (`nlp/`), which turns subtitle cue texts into
//! German sentences. It is reached only inside the cluster.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use url::Url;

/// A sentence and the cues it was taken from, as indexes into the cue texts sent.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sentence {
    pub text: String,
    pub first_cue: usize,
    pub last_cue: usize,
    /// The sentence's counted words as lowercase lemmas, in order, with
    /// repeats: no names, numbers or punctuation, separable verbs rejoined.
    pub lemmas: Vec<String>,
    /// How each of `lemmas` is written, lowercased, at the same index.
    pub forms: Vec<String>,
}

#[derive(Clone)]
pub struct Nlp {
    http: reqwest::Client,
    sentences_url: Url,
}

impl Nlp {
    /// A capture fails rather than waiting longer than this for its sentences.
    const TIMEOUT: Duration = Duration::from_secs(30);

    pub fn new(base_url: &Url) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: reqwest::Client::builder().timeout(Self::TIMEOUT).build()?,
            sentences_url: base_url
                .join("sentences")
                .expect("a path joins any base URL"),
        })
    }

    /// Splits the cue texts, in film order, into sentences that may run across cues.
    pub async fn sentences(&self, cue_texts: &[&str]) -> Result<Vec<Sentence>, reqwest::Error> {
        #[derive(Serialize)]
        struct Request<'a> {
            cues: &'a [&'a str],
        }
        #[derive(Deserialize)]
        struct Response {
            sentences: Vec<Sentence>,
        }

        let response: Response = self
            .http
            .post(self.sentences_url.clone())
            .json(&Request { cues: cue_texts })
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        Ok(response.sentences)
    }
}
