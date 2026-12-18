use diesel::{ExpressionMethods, QueryDsl, QueryResult, Queryable, Selectable, SelectableHelper};
use diesel_async::{AsyncPgConnection, RunQueryDsl};
use serde::Serialize;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::schema::film_tracker::extension_keys;

/// A key as the owner sees it in the list: never its value or hash.
#[derive(Queryable, Selectable, Serialize)]
#[diesel(table_name = extension_keys, check_for_backend(diesel::pg::Pg))]
#[serde(rename_all = "camelCase")]
pub struct ExtensionKey {
    id: Uuid,
    name: String,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    last_used_at: Option<OffsetDateTime>,
}

/// Newest first.
pub async fn list(conn: &mut AsyncPgConnection) -> QueryResult<Vec<ExtensionKey>> {
    extension_keys::table
        .select(ExtensionKey::as_select())
        .order((extension_keys::created_at.desc(), extension_keys::id))
        .load(conn)
        .await
}

pub async fn insert(
    conn: &mut AsyncPgConnection,
    name: &str,
    key_hash: &[u8],
) -> QueryResult<ExtensionKey> {
    diesel::insert_into(extension_keys::table)
        .values((
            extension_keys::name.eq(name),
            extension_keys::key_hash.eq(key_hash),
        ))
        .returning(ExtensionKey::as_returning())
        .get_result(conn)
        .await
}

/// Records that the key with this hash was used now. Returns false when no
/// key has this hash, so finding and touching the key is one statement.
pub async fn mark_used(conn: &mut AsyncPgConnection, key_hash: &[u8]) -> QueryResult<bool> {
    let updated =
        diesel::update(extension_keys::table.filter(extension_keys::key_hash.eq(key_hash)))
            .set(extension_keys::last_used_at.eq(diesel::dsl::now))
            .execute(conn)
            .await?;
    Ok(updated > 0)
}

/// Returns how many keys were deleted: 0 when none has this id.
pub async fn delete(conn: &mut AsyncPgConnection, id: Uuid) -> QueryResult<usize> {
    diesel::delete(extension_keys::table.find(id))
        .execute(conn)
        .await
}
