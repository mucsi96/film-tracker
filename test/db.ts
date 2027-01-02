// Node only: direct access to the test pod's PostgreSQL and the server's
// storage directory, for arranging and resetting state.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { resetLearnLanguage } from "./learn-language.ts";
import { resetOpenai } from "./openai.ts";
import { resetRtl } from "./rtl.ts";
import { resetTmdb } from "./tmdb.ts";
import { pod } from "./pod.ts";

const pool = new pg.Pool({
  host: "localhost",
  port: pod.dbPort,
  database: "test",
  user: "postgres",
  password: "postgres",
});

/** Host directory the server's STORAGE_DIRECTORY is mounted from. */
const storageDirectory = fileURLToPath(new URL("./storage", import.meta.url));

export type FilmFixture = {
  title: string;
  year: number;
  genres: string[];
  /** The film's RTL+ program id; the next free one unless given. */
  programId?: number;
  /**
   * The RTL+ player page it was captured from; unless given,
   * `https://plus.rtl.de/video-tv/filme/film-p_<programId>/video/film-c_<programId>`.
   */
  rtlUrl?: string;
  /** Actor names in billing order. */
  cast?: string[];
  description?: string;
  durationSeconds?: number;
  /** Subtitle sentence texts in film order, two seconds apart. */
  sentences?: string[];
  /** A JPEG stored as the film's poster file, named as the server names it. */
  poster?: Buffer;
  /** The outcome of the film's latest TMDB cast lookup; `found` unless given. */
  castLookup?: "pending" | "found" | "not_found" | "failed";
  /** The film's counted lemmas with their occurrences; none unless given. */
  lemmas?: Record<string, number>;
  /** When the film was marked as watched, in ISO 8601; not watched unless given. */
  watchedAt?: string;
  /** Whether the film is being watched; not unless given, and never together with `watchedAt`. */
  watching?: boolean;
};

/** Empties every app table (keeping Diesel's migration table) and the storage directory, and resets the mocks. */
export async function resetState(): Promise<void> {
  await resetRtl();
  await resetTmdb();
  await resetLearnLanguage();
  await resetOpenai();

  const { rows } = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'film_tracker'
       AND table_name <> '__diesel_schema_migrations'`,
  );
  if (rows.length > 0) {
    const tables = rows.map(({ table_name }) => `film_tracker."${table_name}"`).join(", ");
    await pool.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
  }

  // Empty, not delete: the directory is mounted into the server container.
  await mkdir(storageDirectory, { recursive: true });
  for (const entry of await readdir(storageDirectory)) {
    await rm(`${storageDirectory}/${entry}`, { recursive: true, force: true });
  }
}

export type ExtensionKeyFixture = {
  name: string;
  /** The key value the extension would send; only its SHA-256 is stored, as the server does. */
  key: string;
  createdAt: string;
  lastUsedAt?: string;
};

/** Inserts an extension key as the server stores it, so tests control its times. */
export async function createExtensionKey(key: ExtensionKeyFixture): Promise<{ id: string }> {
  const {
    rows: [{ id }],
  } = await pool.query<{ id: string }>(
    `INSERT INTO film_tracker.extension_keys (name, key_hash, created_at, last_used_at)
     VALUES ($1, sha256(convert_to($2, 'UTF8')), $3, $4)
     RETURNING id`,
    [key.name, key.key, key.createdAt, key.lastUsedAt ?? null],
  );
  return { id };
}

/** Every stored extension key record: its name, its hash in hex and the whole row as JSON text. */
export async function getExtensionKeyRecords(): Promise<{ name: string; keyHash: string; record: string }[]> {
  const { rows } = await pool.query<{ name: string; key_hash: string; record: string }>(
    `SELECT name, encode(key_hash, 'hex') AS key_hash, row_to_json(k)::text AS record
     FROM film_tracker.extension_keys k ORDER BY created_at`,
  );
  return rows.map(({ name, key_hash, record }) => ({ name, keyHash: key_hash, record }));
}

export type StoredSentence = { startMs: number; endMs: number; text: string };

/** A film's stored subtitle sentences, in film order. */
export async function getFilmSentences(filmId: string): Promise<StoredSentence[]> {
  const { rows } = await pool.query<StoredSentence>(
    `SELECT start_ms AS "startMs", end_ms AS "endMs", text
     FROM film_tracker.film_sentences WHERE film_id = $1 ORDER BY start_ms, id`,
    [filmId],
  );
  return rows;
}

/** The id of the film stored for an RTL+ program id, for reading back what a capture stored. */
export async function getFilmId(programId: number): Promise<string> {
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM film_tracker.films WHERE rtl_program_id = $1", [
    programId,
  ]);
  if (!rows[0]) throw new Error(`No film is stored for program ${programId}`);
  return rows[0].id;
}

/** A film's stored status: whether it is being watched or watched, and neither when it is not watched. */
export async function getFilmStatus(filmId: string): Promise<{ watching: boolean; watched: boolean }> {
  const { rows } = await pool.query<{ watching: boolean; watched: boolean }>(
    "SELECT watching, watched_at IS NOT NULL AS watched FROM film_tracker.films WHERE id = $1",
    [filmId],
  );
  return rows[0];
}

/** The poster path stored for an RTL+ program id, relative to the storage directory. */
export async function getPosterPath(programId: number): Promise<string | null> {
  const { rows } = await pool.query<{ poster_path: string | null }>(
    "SELECT poster_path FROM film_tracker.films WHERE rtl_program_id = $1",
    [programId],
  );
  if (!rows[0]) throw new Error(`No film is stored for program ${programId}`);
  return rows[0].poster_path;
}

/** Every file in the server's poster folder, as paths relative to the storage directory with their bytes. */
export async function getPosterFiles(): Promise<{ path: string; bytes: Buffer }[]> {
  const entries = await readdir(`${storageDirectory}/posters`).catch(() => []);
  return Promise.all(
    entries.sort().map(async (name) => ({
      path: `posters/${name}`,
      bytes: await readFile(`${storageDirectory}/posters/${name}`),
    })),
  );
}

/** How many films, genres and sentences are stored, to check that nothing was saved. */
export async function getStoredCounts(): Promise<{ films: number; genres: number; sentences: number }> {
  const {
    rows: [counts],
  } = await pool.query<{ films: number; genres: number; sentences: number }>(
    `SELECT (SELECT count(*) FROM film_tracker.films)::int AS films,
            (SELECT count(*) FROM film_tracker.genres)::int AS genres,
            (SELECT count(*) FROM film_tracker.film_sentences)::int AS sentences`,
  );
  return counts;
}

/** Every stored actor, by TMDB person id, with how many films each is linked to. */
export async function getActors(): Promise<{ tmdbPersonId: number; name: string; films: number }[]> {
  const { rows } = await pool.query<{ tmdbPersonId: number; name: string; films: number }>(
    `SELECT a.tmdb_person_id AS "tmdbPersonId", a.name,
            (SELECT count(*) FROM film_tracker.film_actors fa WHERE fa.actor_id = a.id)::int AS films
     FROM film_tracker.actors a ORDER BY a.tmdb_person_id`,
  );
  return rows;
}

/** The TMDB id stored for an RTL+ program id. */
export async function getTmdbId(programId: number): Promise<number | null> {
  const { rows } = await pool.query<{ tmdb_id: number | null }>(
    "SELECT tmdb_id FROM film_tracker.films WHERE rtl_program_id = $1",
    [programId],
  );
  if (!rows[0]) throw new Error(`No film is stored for program ${programId}`);
  return rows[0].tmdb_id;
}

/** Deletes every poster file but keeps the paths stored, as if a file were lost. */
export async function deletePosterFiles(): Promise<void> {
  await rm(`${storageDirectory}/posters`, { recursive: true, force: true });
}

/** Writes a poster as `posters/<programId>-<first 16 hex digits of its SHA-256>.jpg` and returns that path. */
async function writePosterFile(programId: number, bytes: Buffer): Promise<string> {
  const path = `posters/${programId}-${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.jpg`;
  await mkdir(`${storageDirectory}/posters`, { recursive: true });
  await writeFile(`${storageDirectory}/${path}`, bytes);
  return path;
}

export type LearnLanguageSettings = { sourceGroupIds: string[]; cardType: string };

/** Stores the Learn Language source groups and card type as if the owner had chosen them in Settings. */
export async function setLearnLanguageSettings({ sourceGroupIds, cardType }: LearnLanguageSettings): Promise<void> {
  await pool.query(
    `INSERT INTO film_tracker.learn_language_settings (source_group_ids, card_type) VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET source_group_ids = excluded.source_group_ids, card_type = excluded.card_type`,
    [sourceGroupIds, cardType],
  );
}

/** The saved Learn Language settings; `null` before the owner saves any. */
export async function getLearnLanguageSettings(): Promise<LearnLanguageSettings | null> {
  const { rows } = await pool.query<LearnLanguageSettings>(
    `SELECT source_group_ids AS "sourceGroupIds", card_type AS "cardType" FROM film_tracker.learn_language_settings`,
  );
  return rows[0] ?? null;
}

/** Inserts a genre linked to no film, as one left behind by a re-capture. */
export async function createGenre(name: string): Promise<void> {
  await pool.query("INSERT INTO film_tracker.genres (name) VALUES ($1)", [name]);
}

/**
 * Inserts a film with its genres, cast and poster, as a capture would store it.
 * Program ids, unless given, and TMDB person ids are assigned in insertion
 * order; an actor already stored under the same name is reused.
 */
export async function createFilm(film: FilmFixture): Promise<{ id: string }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [{ id, rtl_program_id }],
    } = await client.query<{ id: string; rtl_program_id: string }>(
      `INSERT INTO film_tracker.films
         (rtl_program_id, rtl_url, title, description, year, duration_seconds, cast_lookup, watched_at, watching)
       SELECT program_id,
              coalesce($6, format('https://plus.rtl.de/video-tv/filme/film-p_%s/video/film-c_%s', program_id, program_id)),
              $1, $2, $3, $4, $5, $8, $9
       FROM (SELECT coalesce($7, max(rtl_program_id) + 1, 1) AS program_id FROM film_tracker.films) AS program
       RETURNING id, rtl_program_id`,
      [
        film.title,
        film.description ?? null,
        film.year,
        film.durationSeconds ?? null,
        film.castLookup ?? "found",
        film.rtlUrl ?? null,
        film.programId ?? null,
        film.watchedAt ?? null,
        film.watching ?? false,
      ],
    );

    if (film.poster) {
      const posterPath = await writePosterFile(Number(rtl_program_id), film.poster);
      await client.query("UPDATE film_tracker.films SET poster_path = $2 WHERE id = $1", [id, posterPath]);
    }

    for (const [position, name] of film.genres.entries()) {
      await client.query(
        `WITH genre AS (
           INSERT INTO film_tracker.genres (name) VALUES ($2)
           ON CONFLICT (name) DO UPDATE SET name = excluded.name
           RETURNING id
         )
         INSERT INTO film_tracker.film_genres (film_id, genre_id, position)
         SELECT $1, id, $3 FROM genre`,
        [id, name, position],
      );
    }

    for (const [billingOrder, name] of (film.cast ?? []).entries()) {
      await client.query(
        `WITH existing AS (
           SELECT id FROM film_tracker.actors WHERE name = $2
         ), created AS (
           INSERT INTO film_tracker.actors (tmdb_person_id, name)
           SELECT next_id, $2
           FROM (SELECT coalesce(max(tmdb_person_id), 0) + 1 AS next_id FROM film_tracker.actors) AS next
           WHERE NOT EXISTS (SELECT 1 FROM existing)
           RETURNING id
         )
         INSERT INTO film_tracker.film_actors (film_id, actor_id, billing_order)
         SELECT $1, id, $3 FROM (SELECT id FROM existing UNION ALL SELECT id FROM created) AS actor`,
        [id, name, billingOrder],
      );
    }

    for (const [index, text] of (film.sentences ?? []).entries()) {
      await client.query(
        `INSERT INTO film_tracker.film_sentences (film_id, start_ms, end_ms, text)
         VALUES ($1, $2, $2 + 1500, $3)`,
        [id, index * 2000, text],
      );
    }

    const lemmas = Object.entries(film.lemmas ?? {});
    await client.query(
      `INSERT INTO film_tracker.film_lemmas (film_id, lemma, occurrences)
       SELECT $1, lemma, occurrences FROM unnest($2::text[], $3::int[]) AS l (lemma, occurrences)`,
      [id, lemmas.map(([lemma]) => lemma), lemmas.map(([, occurrences]) => occurrences)],
    );

    await client.query("COMMIT");
    return { id };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
