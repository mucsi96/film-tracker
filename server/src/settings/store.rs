use diesel::upsert::excluded;
use diesel::{ExpressionMethods, OptionalExtension, QueryDsl, QueryResult};
use diesel_async::{AsyncPgConnection, RunQueryDsl};
use serde::Serialize;

use crate::schema::film_tracker::learn_language_settings as settings;

/// Which Learn Language words count as known.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearnLanguageSettings {
    /// No group means Learn Language is not asked and nothing counts as known.
    pub source_group_ids: Vec<String>,
    /// A Learn Language card type, such as `VOCABULARY`.
    pub card_type: String,
}

impl Default for LearnLanguageSettings {
    /// Before the owner chooses: no group, and the only card type whose cards
    /// hold single words.
    fn default() -> Self {
        Self {
            source_group_ids: Vec::new(),
            card_type: "VOCABULARY".to_owned(),
        }
    }
}

/// The saved settings, or the defaults when none are saved.
pub async fn learn_language(conn: &mut AsyncPgConnection) -> QueryResult<LearnLanguageSettings> {
    let saved = settings::table
        .select((settings::source_group_ids, settings::card_type))
        .first::<(Vec<Option<String>>, String)>(conn)
        .await
        .optional()?;
    Ok(saved
        .map(|(source_group_ids, card_type)| LearnLanguageSettings {
            // The column allows null elements, but the server never writes one.
            source_group_ids: source_group_ids.into_iter().flatten().collect(),
            card_type,
        })
        .unwrap_or_default())
}

/// Replaces the saved settings.
pub async fn save_learn_language(
    conn: &mut AsyncPgConnection,
    learn_language: &LearnLanguageSettings,
) -> QueryResult<()> {
    diesel::insert_into(settings::table)
        .values((
            settings::id.eq(true),
            settings::source_group_ids.eq(&learn_language.source_group_ids),
            settings::card_type.eq(&learn_language.card_type),
        ))
        .on_conflict(settings::id)
        .do_update()
        .set((
            settings::source_group_ids.eq(excluded(settings::source_group_ids)),
            settings::card_type.eq(excluded(settings::card_type)),
        ))
        .execute(conn)
        .await?;
    Ok(())
}
