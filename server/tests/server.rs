//! Needs PostgreSQL from `podman kube play --replace server/dev-db-pod.yaml`,
//! or another server given in `TEST_DATABASE_URL`.

use std::{
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use film_tracker_server::{app, database};
use sea_orm::{ConnectionTrait, Database, DatabaseConnection, DbBackend, Statement};
use tower::ServiceExt;

/// The server from `dev-db-pod.yaml`.
const DEV_DB_URL: &str = "postgres://postgres:postgres@127.0.0.1:5490/film_tracker";

/// Creates an empty database, so tests run in parallel without seeing each other's rows.
async fn fresh_database_url() -> String {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let server = std::env::var("TEST_DATABASE_URL").unwrap_or_else(|_| DEV_DB_URL.into());
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let name = format!("test_{nanos}_{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let admin = Database::connect(&server).await.unwrap_or_else(|error| {
        panic!("{error}: start PostgreSQL with `podman kube play --replace server/dev-db-pod.yaml`")
    });
    admin
        .execute_unprepared(&format!("CREATE DATABASE {name}"))
        .await
        .unwrap();
    admin.close().await.unwrap();
    let mut url = url::Url::parse(&server).unwrap();
    url.set_path(&name);
    url.into()
}

/// A fresh database, connected and migrated the way the server does at startup.
async fn migrated_database() -> DatabaseConnection {
    database::connect(&fresh_database_url().await)
        .await
        .unwrap()
}

async fn healthz(db: DatabaseConnection) -> StatusCode {
    app(db)
        .oneshot(Request::get("/healthz").body(Body::empty()).unwrap())
        .await
        .unwrap()
        .status()
}

async fn count(db: &DatabaseConnection, sql: &str) -> i64 {
    db.query_one_raw(Statement::from_string(DbBackend::Postgres, sql))
        .await
        .unwrap()
        .unwrap()
        .try_get_by_index(0)
        .unwrap()
}

async fn insert_film(db: &DatabaseConnection, rtl_program_id: i64) {
    db.execute_unprepared(&format!(
        "INSERT INTO films (rtl_program_id, rtl_url, title, year) \
         VALUES ({rtl_program_id}, 'https://plus.rtl.de/video-tv/filme/dune-p_{rtl_program_id}', 'Dune', 2021)"
    ))
    .await
    .unwrap();
}

#[test]
fn prints_its_version() {
    let output = Command::new(env!("CARGO_BIN_EXE_film-tracker-server"))
        .arg("--version")
        .output()
        .unwrap();

    assert!(output.status.success());
    assert!(
        String::from_utf8(output.stdout)
            .unwrap()
            .starts_with("film-tracker-server ")
    );
}

#[tokio::test]
async fn is_healthy_once_migrated() {
    let db = migrated_database().await;

    assert_eq!(healthz(db).await, StatusCode::OK);
}

#[tokio::test]
async fn is_unhealthy_while_a_migration_is_pending() {
    let db = migrated_database().await;
    db.execute_unprepared("DELETE FROM seaql_migrations")
        .await
        .unwrap();

    assert_eq!(healthz(db).await, StatusCode::SERVICE_UNAVAILABLE);
}

#[tokio::test]
async fn is_unhealthy_without_database_access() {
    let db = migrated_database().await;
    let app_db = db.clone();
    db.close().await.unwrap();

    assert_eq!(healthz(app_db).await, StatusCode::SERVICE_UNAVAILABLE);
}

#[tokio::test]
async fn restarting_keeps_existing_films() {
    let url = fresh_database_url().await;
    let db = database::connect(&url).await.unwrap();
    insert_film(&db, 277130).await;
    db.close().await.unwrap();

    let db = database::connect(&url).await.unwrap();

    assert_eq!(count(&db, "SELECT count(*) FROM films").await, 1);
    assert_eq!(healthz(db).await, StatusCode::OK);
}

#[tokio::test]
async fn tables_live_in_the_film_tracker_schema() {
    let db = migrated_database().await;

    let tables = count(
        &db,
        "SELECT count(*) FROM pg_tables WHERE schemaname = 'film_tracker' AND tablename IN \
         ('films', 'genres', 'film_genres', 'actors', 'film_actors', 'film_sentences', 'seaql_migrations')",
    )
    .await;
    let sentence_index = count(
        &db,
        "SELECT count(*) FROM pg_indexes WHERE schemaname = 'film_tracker' \
         AND indexdef LIKE '%ON film_tracker.film_sentences USING btree (film_id, start_ms)'",
    )
    .await;

    assert_eq!(tables, 7);
    assert_eq!(sentence_index, 1);
}

#[tokio::test]
async fn a_program_id_is_stored_once() {
    let db = migrated_database().await;
    insert_film(&db, 277130).await;

    let duplicate = db
        .execute_unprepared(
            "INSERT INTO films (rtl_program_id, rtl_url, title, year) \
             VALUES (277130, 'https://plus.rtl.de/x', 'Dune', 2021)",
        )
        .await;

    assert!(duplicate.is_err());
}

#[tokio::test]
async fn deleting_a_film_deletes_its_genres_cast_and_sentences_but_not_shared_rows() {
    let db = migrated_database().await;
    insert_film(&db, 277130).await;
    db.execute_unprepared(
        "INSERT INTO genres (name) VALUES ('Science Fiction');
         INSERT INTO actors (tmdb_person_id, name) VALUES (1190668, 'Timothée Chalamet');
         INSERT INTO film_genres (film_id, genre_id, position)
             SELECT films.id, genres.id, 0 FROM films, genres;
         INSERT INTO film_actors (film_id, actor_id, billing_order)
             SELECT films.id, actors.id, 0 FROM films, actors;
         INSERT INTO film_sentences (film_id, start_ms, end_ms, text)
             SELECT id, 1000, 2500, 'Träume sind Botschaften aus der Tiefe.' FROM films;",
    )
    .await
    .unwrap();

    db.execute_unprepared("DELETE FROM films").await.unwrap();

    assert_eq!(count(&db, "SELECT count(*) FROM film_genres").await, 0);
    assert_eq!(count(&db, "SELECT count(*) FROM film_actors").await, 0);
    assert_eq!(count(&db, "SELECT count(*) FROM film_sentences").await, 0);
    assert_eq!(count(&db, "SELECT count(*) FROM genres").await, 1);
    assert_eq!(count(&db, "SELECT count(*) FROM actors").await, 1);
}

#[tokio::test]
async fn a_sentence_cannot_end_before_it_starts() {
    let db = migrated_database().await;
    insert_film(&db, 277130).await;

    let backwards = db
        .execute_unprepared(
            "INSERT INTO film_sentences (film_id, start_ms, end_ms, text) \
             SELECT id, 2500, 1000, 'Rückwärts.' FROM films",
        )
        .await;

    assert!(backwards.is_err());
}
