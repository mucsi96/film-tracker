use chrono::{DateTime, Utc};
use diesel::prelude::*;
use serde::Serialize;
use uuid::Uuid;

use crate::schema::film_tracker::extension_keys;

/// A key as the owner sees it in the list: never its value or hash.
#[derive(Queryable, Selectable, Serialize)]
#[diesel(table_name = extension_keys, check_for_backend(diesel::pg::Pg))]
#[serde(rename_all = "camelCase")]
pub struct ExtensionKey {
    id: Uuid,
    name: String,
    created_at: DateTime<Utc>,
    last_used_at: Option<DateTime<Utc>>,
}

/// Newest first.
pub fn list(conn: &mut PgConnection) -> QueryResult<Vec<ExtensionKey>> {
    extension_keys::table
        .select(ExtensionKey::as_select())
        .order((extension_keys::created_at.desc(), extension_keys::id))
        .load(conn)
}

pub fn create(conn: &mut PgConnection, name: &str, key_hash: &[u8]) -> QueryResult<ExtensionKey> {
    diesel::insert_into(extension_keys::table)
        .values((
            extension_keys::name.eq(name),
            extension_keys::key_hash.eq(key_hash),
        ))
        .returning(ExtensionKey::as_returning())
        .get_result(conn)
}

/// Whether a key with that id existed.
pub fn delete(conn: &mut PgConnection, id: Uuid) -> QueryResult<bool> {
    let deleted = diesel::delete(extension_keys::table.find(id)).execute(conn)?;
    Ok(deleted > 0)
}
