//! Client for TMDB, where a captured film's main cast comes from (RTL+ has no
//! cast data). Which titles to search, which result to pick and which cast
//! members to keep are pure functions; the client only runs them.

use std::time::Duration;

use serde::Deserialize;
use url::Url;

/// The titles to search, in order, until a search picks a movie: the full
/// title, then, when it has a subtitle after " - ", the part before it. RTL+
/// titles may add a German subtitle TMDB does not have.
pub fn search_titles(title: &str) -> Vec<&str> {
    // Trimmed first, so the part before " - " is never empty.
    let title = title.trim();
    let mut titles = vec![title];
    if let Some((main_title, _)) = title.split_once(" - ") {
        titles.push(main_title.trim_end());
    }
    titles
}

/// A movie search result: its German title (the search asks for `de-DE`), its
/// original title and its release date (`YYYY-MM-DD`, empty when unknown).
#[derive(Deserialize)]
pub struct Movie {
    id: i32,
    #[serde(default)]
    title: String,
    #[serde(default)]
    original_title: String,
    #[serde(default)]
    release_date: String,
}

/// Picks the film among the results of a search for `title`. The search is not
/// limited to a year, because RTL+ and TMDB may date a film years apart; the
/// year chooses instead. A movie with an equal German or original title wins,
/// the one released nearest `year` (TMDB's order breaks a tie). Without one,
/// TMDB's first result is taken only when released at most a year from `year`.
pub fn choose(results: &[Movie], title: &str, year: i32) -> Option<i32> {
    let title = comparable(title);
    let distance = |movie: &Movie| release_year(movie).map(|released| (released - year).abs());
    results
        .iter()
        .filter(|movie| {
            comparable(&movie.title) == title || comparable(&movie.original_title) == title
        })
        .min_by_key(|movie| distance(movie).unwrap_or(i32::MAX))
        .or_else(|| {
            results
                .first()
                .filter(|movie| distance(movie).is_some_and(|years| years <= 1))
        })
        .map(|movie| movie.id)
}

fn release_year(movie: &Movie) -> Option<i32> {
    movie.release_date.get(..4)?.parse().ok()
}

/// A title in lower case with punctuation and spacing reduced to single spaces,
/// so "Kill Bill: Vol. 2" equals "Kill Bill - Vol 2".
fn comparable(title: &str) -> String {
    title
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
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
        for search_title in search_titles(title) {
            let results = self.search(search_title).await?;
            if let Some(tmdb_id) = choose(&results, search_title, year) {
                let cast = self.cast(tmdb_id).await?;
                return Ok(Some(Match {
                    tmdb_id,
                    cast: main_cast(cast),
                }));
            }
        }
        Ok(None)
    }

    /// TMDB's first page of results, in its order of relevance.
    async fn search(&self, title: &str) -> Result<Vec<Movie>, LookupError> {
        #[derive(Deserialize)]
        struct Response {
            results: Vec<Movie>,
        }

        let response: Response = self
            .get("3/search/movie", &[("query", title), ("language", "de-DE")])
            .await?;
        Ok(response.results)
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
    fn searches_the_title() {
        assert_eq!(search_titles("16 Blocks"), ["16 Blocks"]);
    }

    #[test]
    fn searches_again_with_the_part_before_a_subtitle() {
        assert_eq!(
            search_titles("The Royal Nanny - Ein königlicher Geheimauftrag"),
            [
                "The Royal Nanny - Ein königlicher Geheimauftrag",
                "The Royal Nanny"
            ]
        );
    }

    #[test]
    fn shortens_at_the_first_subtitle_separator() {
        assert_eq!(
            search_titles("Mission - Teil 2 - Die Rückkehr")[1],
            "Mission"
        );
    }

    #[test]
    fn does_not_shorten_at_a_hyphen_inside_a_word() {
        assert_eq!(search_titles("Spider-Man"), ["Spider-Man"]);
    }

    #[test]
    fn ignores_whitespace_around_the_title() {
        assert_eq!(
            search_titles("  Nachtzug - Die Reise  "),
            ["Nachtzug - Die Reise", "Nachtzug"]
        );
    }

    fn movie(id: i32, title: &str, original_title: &str, release_date: &str) -> Movie {
        Movie {
            id,
            title: title.to_owned(),
            original_title: original_title.to_owned(),
            release_date: release_date.to_owned(),
        }
    }

    #[test]
    fn chooses_an_equal_title_over_the_first_result() {
        let results = [
            movie(1, "Jumper - Die Rückkehr", "Jumper 2", "2007-03-01"),
            movie(2, "Jumper", "Jumper", "2008-02-13"),
        ];

        assert_eq!(choose(&results, "Jumper", 2007), Some(2));
    }

    #[test]
    fn chooses_the_equal_title_released_nearest_the_year() {
        let results = [
            movie(1, "Karate Kid", "The Karate Kid", "1984-06-22"),
            movie(2, "Karate Kid", "The Karate Kid", "2010-06-10"),
        ];

        assert_eq!(choose(&results, "Karate Kid", 2010), Some(2));
        assert_eq!(choose(&results, "Karate Kid", 1985), Some(1));
    }

    #[test]
    fn keeps_tmdb_order_between_equal_titles_as_near() {
        let results = [
            movie(1, "Dune", "Dune", "2020-01-01"),
            movie(2, "Dune", "Dune", "2022-01-01"),
        ];

        assert_eq!(choose(&results, "Dune", 2021), Some(1));
    }

    #[test]
    fn chooses_an_equal_title_whatever_its_year() {
        let results = [movie(1, "Traumfrauen", "Traumfrauen", "2015-02-19")];

        assert_eq!(choose(&results, "Traumfrauen", 2018), Some(1));
    }

    #[test]
    fn chooses_an_equal_original_title() {
        let results = [
            movie(1, "Stirb langsam 2", "Die Hard 2", "1990-07-02"),
            movie(2, "Stirb langsam", "Die Hard", "1988-07-15"),
        ];

        assert_eq!(choose(&results, "Die Hard", 1988), Some(2));
    }

    #[test]
    fn compares_titles_without_case_and_punctuation() {
        let results = [
            movie(1, "Kill Bill - Volume 1", "Kill Bill: Vol. 1", "2003-10-10"),
            movie(2, "Kill Bill - Volume 2", "Kill Bill: Vol. 2", "2004-04-16"),
        ];

        assert_eq!(choose(&results, "KILL BILL vol 2", 2004), Some(2));
    }

    #[test]
    fn chooses_the_first_result_from_a_year_apart() {
        let results = [movie(
            1,
            "Angelo! - Wach auf, es ist Weihnachten!",
            "Angelo - Réveille-toi ! C'est Noël",
            "2021-12-13",
        )];

        assert_eq!(
            choose(&results, "Wach auf, es ist Weihnachten!", 2022),
            Some(1)
        );
    }

    #[test]
    fn does_not_choose_the_first_result_from_two_years_apart() {
        let results = [movie(
            1,
            "Der Nachtzug nach Lissabon",
            "Night Train to Lisbon",
            "2019-03-07",
        )];

        assert_eq!(choose(&results, "Nachtzug", 2021), None);
    }

    #[test]
    fn does_not_choose_a_first_result_without_a_release_date() {
        let results = [movie(1, "Nachtzug nach Paris", "Nachtzug nach Paris", "")];

        assert_eq!(choose(&results, "Nachtzug", 2021), None);
    }

    #[test]
    fn prefers_an_equal_title_with_a_release_date() {
        let results = [
            movie(1, "Nachtzug", "Nachtzug", ""),
            movie(2, "Nachtzug", "Nachtzug", "2030-01-01"),
        ];

        assert_eq!(choose(&results, "Nachtzug", 2021), Some(2));
    }

    #[test]
    fn chooses_nothing_without_results() {
        assert_eq!(choose(&[], "Der Wintergarten", 2024), None);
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
