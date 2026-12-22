//! Client for Learn Language's internal endpoints: which lemmas the owner
//! already knows, and the source groups and card types to choose them from.
//! They are reached only inside the cluster.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use url::Url;

#[derive(Clone)]
pub struct LearnLanguage {
    http: reqwest::Client,
    known_lemmas_url: Url,
    word_sources_url: Url,
}

/// What the owner chooses from in Settings, as Learn Language lists it: the
/// source groups sorted by name and the card types in its own order.
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WordSources {
    source_groups: Vec<SourceGroup>,
    card_types: Vec<String>,
}

#[derive(Deserialize, Serialize)]
struct SourceGroup {
    id: String,
    name: String,
}

impl LearnLanguage {
    /// The film list and Settings wait no longer than this before they show
    /// Learn Language as unavailable.
    const TIMEOUT: Duration = Duration::from_secs(2);

    pub fn new(base_url: &Url) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: reqwest::Client::builder().timeout(Self::TIMEOUT).build()?,
            known_lemmas_url: base_url
                .join("internal/known-lemmas")
                .expect("a path joins any base URL"),
            word_sources_url: base_url
                .join("internal/word-sources")
                .expect("a path joins any base URL"),
        })
    }

    /// The lowercase lemmas the owner knows: the known words and the words of
    /// the cards of `card_type` in the sources of `source_group_ids`. `None`
    /// when Learn Language failed or did not answer in time, which is logged.
    pub async fn known_lemmas(
        &self,
        source_group_ids: &[String],
        card_type: &str,
    ) -> Option<Vec<String>> {
        #[derive(Deserialize)]
        struct Response {
            lemmas: Vec<String>,
        }

        let mut url = self.known_lemmas_url.clone();
        url.query_pairs_mut()
            .extend_pairs(source_group_ids.iter().map(|id| ("groupId", id)))
            .append_pair("cardType", card_type);
        let response: Result<Response, reqwest::Error> = async {
            self.http
                .get(url)
                .send()
                .await?
                .error_for_status()?
                .json()
                .await
        }
        .await;
        response
            .inspect_err(
                |error| tracing::warn!(%error, "Learn Language's known lemmas are unavailable"),
            )
            .ok()
            .map(|response| response.lemmas)
    }

    /// The source groups and card types the owner can choose from.
    pub async fn word_sources(&self) -> Result<WordSources, reqwest::Error> {
        self.http
            .get(self.word_sources_url.clone())
            .send()
            .await?
            .error_for_status()?
            .json()
            .await
    }
}
