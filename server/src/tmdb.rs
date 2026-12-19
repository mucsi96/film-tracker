//! Client for TMDB, where a captured film's main cast comes from (RTL+ has no
//! cast data). Which searches to run and which cast members to keep are pure
//! functions; the client only runs them.

use std::time::Duration;

use serde::Deserialize;
use url::Url;

/// A movie search: the title in German, narrowed by the release year.
#[derive(Debug, PartialEq, Eq)]
pub struct Search<'a> {
    pub title: &'a str,
    pub year: i32,
}

/// The searches to run, in order, until one finds a movie: the full title, then,
/// when it has a subtitle after " - ", the part before it. RTL+ titles often add a
/// German subtitle TMDB does not have ("The Royal Nanny - Ein königlicher Geheimauftrag").
pub fn searches(title: &str, year: i32) -> Vec<Search<'_>> {
    // Trimmed first, so the part before " - " is never empty.
    let title = title.trim();
    let mut searches = vec![Search { title, year }];
    if let Some((main_title, _)) = title.split_once(" - ") {
        searches.push(Search {
            title: main_title.trim_end(),
            year,
        });
    }
    searches
}

/// How many of the top-billed actors are kept.
pub const MAIN_CAST_SIZE: usize = 5;

/// A cast member as TMDB lists them; `order` is the billing order, 0 first.
#[derive(Deserialize)]
pub struct CastMember {
    id: i32,
    name: String,
    order: i32,
}

/// An actor of the main cast, identified by their TMDB person id.
#[derive(Debug, PartialEq, Eq)]
pub struct Actor {
    pub tmdb_person_id: i32,
    pub name: String,
}

/// The first actors in billing order. An actor TMDB lists in two roles is kept
/// once, at their first billing.
pub fn main_cast(mut cast: Vec<CastMember>) -> Vec<Actor> {
    cast.sort_by_key(|member| member.order);
    cast.into_iter()
        .fold(Vec::<Actor>::new(), |mut main_cast, member| {
            if !main_cast
                .iter()
                .any(|actor| actor.tmdb_person_id == member.id)
            {
                main_cast.push(Actor {
                    tmdb_person_id: member.id,
                    name: member.name,
                });
            }
            main_cast
        })
        .into_iter()
        .take(MAIN_CAST_SIZE)
        .collect()
}

/// The TMDB movie a film was matched to, and its main cast in billing order.
pub struct Match {
    pub tmdb_id: i32,
    pub cast: Vec<Actor>,
}

#[derive(Debug, thiserror::Error)]
pub enum LookupError {
    #[error("TMDB did not answer within {} s", Tmdb::BUDGET.as_secs())]
    Timeout,
    /// Without the URL, which carries the API key.
    #[error("TMDB request failed: {0}")]
    Request(reqwest::Error),
}

impl From<reqwest::Error> for LookupError {
    fn from(error: reqwest::Error) -> Self {
        Self::Request(error.without_url())
    }
}

#[derive(Clone)]
pub struct Tmdb {
    http: reqwest::Client,
    base_url: Url,
    api_key: String,
}

impl Tmdb {
    /// The whole lookup, every request included, gives up after this, so a
    /// capture never waits longer for its cast.
    pub const BUDGET: Duration = Duration::from_secs(10);

    pub fn new(base_url: Url, api_key: String) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: reqwest::Client::builder().timeout(Self::BUDGET).build()?,
            base_url,
            api_key,
        })
    }

    /// The film's TMDB movie and main cast, or `None` when no search finds a movie.
    pub async fn find_cast(&self, title: &str, year: i32) -> Result<Option<Match>, LookupError> {
        tokio::time::timeout(Self::BUDGET, self.look_up(title, year))
            .await
            .map_err(|_| LookupError::Timeout)?
    }

    async fn look_up(&self, title: &str, year: i32) -> Result<Option<Match>, LookupError> {
        for search in searches(title, year) {
            if let Some(tmdb_id) = self.first_result(&search).await? {
                let cast = self.cast(tmdb_id).await?;
                return Ok(Some(Match {
                    tmdb_id,
                    cast: main_cast(cast),
                }));
            }
        }
        Ok(None)
    }

    async fn first_result(&self, search: &Search<'_>) -> Result<Option<i32>, LookupError> {
        #[derive(Deserialize)]
        struct Response {
            results: Vec<Movie>,
        }
        #[derive(Deserialize)]
        struct Movie {
            id: i32,
        }

        let year = search.year.to_string();
        let response: Response = self
            .get(
                "3/search/movie",
                &[
                    ("query", search.title),
                    ("year", &year),
                    ("language", "de-DE"),
                ],
            )
            .await?;
        Ok(response.results.first().map(|movie| movie.id))
    }

    async fn cast(&self, tmdb_id: i32) -> Result<Vec<CastMember>, LookupError> {
        #[derive(Deserialize)]
        struct Response {
            cast: Vec<CastMember>,
        }

        let response: Response = self
            .get(
                &format!("3/movie/{tmdb_id}/credits"),
                &[("language", "de-DE")],
            )
            .await?;
        Ok(response.cast)
    }

    async fn get<T: serde::de::DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, &str)],
    ) -> Result<T, LookupError> {
        let mut url = self.base_url.join(path).expect("a path joins any base URL");
        url.query_pairs_mut()
            .extend_pairs(query)
            .append_pair("api_key", &self.api_key);
        Ok(self
            .http
            .get(url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn searches_the_title_with_the_year() {
        assert_eq!(
            searches("16 Blocks", 2006),
            [Search {
                title: "16 Blocks",
                year: 2006
            }]
        );
    }

    #[test]
    fn searches_again_with_the_part_before_a_subtitle() {
        assert_eq!(
            searches("The Royal Nanny - Ein königlicher Geheimauftrag", 2022),
            [
                Search {
                    title: "The Royal Nanny - Ein königlicher Geheimauftrag",
                    year: 2022
                },
                Search {
                    title: "The Royal Nanny",
                    year: 2022
                },
            ]
        );
    }

    #[test]
    fn shortens_at_the_first_subtitle_separator() {
        assert_eq!(
            searches("Mission - Teil 2 - Die Rückkehr", 2020)[1],
            Search {
                title: "Mission",
                year: 2020
            }
        );
    }

    #[test]
    fn does_not_shorten_at_a_hyphen_inside_a_word() {
        assert_eq!(searches("Spider-Man", 2002).len(), 1);
    }

    #[test]
    fn ignores_whitespace_around_the_title() {
        assert_eq!(
            searches("  Nachtzug - Die Reise  ", 2021),
            [
                Search {
                    title: "Nachtzug - Die Reise",
                    year: 2021
                },
                Search {
                    title: "Nachtzug",
                    year: 2021
                },
            ]
        );
    }

    fn member(id: i32, name: &str, order: i32) -> CastMember {
        CastMember {
            id,
            name: name.to_owned(),
            order,
        }
    }

    fn actor(tmdb_person_id: i32, name: &str) -> Actor {
        Actor {
            tmdb_person_id,
            name: name.to_owned(),
        }
    }

    #[test]
    fn main_cast_is_the_first_five_in_billing_order() {
        let cast = vec![
            member(2, "B", 1),
            member(6, "F", 5),
            member(1, "A", 0),
            member(4, "D", 3),
            member(5, "E", 4),
            member(3, "C", 2),
        ];

        assert_eq!(
            main_cast(cast),
            [
                actor(1, "A"),
                actor(2, "B"),
                actor(3, "C"),
                actor(4, "D"),
                actor(5, "E")
            ]
        );
    }

    #[test]
    fn main_cast_keeps_an_actor_in_two_roles_once() {
        let cast = vec![member(1, "A", 0), member(1, "A", 1), member(2, "B", 2)];

        assert_eq!(main_cast(cast), [actor(1, "A"), actor(2, "B")]);
    }
}
