//! Client for Learn Language's internal known-lemmas endpoint, which says which
//! lemmas the owner already knows. It is reached only inside the cluster.

use std::time::Duration;

use serde::Deserialize;
use url::Url;

#[derive(Clone)]
pub struct LearnLanguage {
    http: reqwest::Client,
    known_lemmas_url: Url,
}

impl LearnLanguage {
    /// The film list waits no longer than this before it shows the known
    /// words as unavailable.
    const TIMEOUT: Duration = Duration::from_secs(2);

    pub fn new(base_url: &Url) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: reqwest::Client::builder().timeout(Self::TIMEOUT).build()?,
            known_lemmas_url: base_url
                .join("internal/known-lemmas")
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
}
