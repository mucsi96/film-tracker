// Mock of the RTL+ pages, subtitle segments and posters the extension reads,
// served for https://plus.rtl.de and the RTL+ image host, which the extension
// tests route here. Every page, film, subtitle and image is made up, in the
// shape the extension's parsers read: the player page's JSON-LD, the program
// page's embedded state and key art, the stream's DASH manifest, TTML inside
// binary segments and JPEG images. Nothing is copied from RTL+.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

type Video = {
  programId: number;
  slug: string;
  title: string;
  /** The JSON-LD type of the player page: a film is a `Movie`, a series episode a `TVEpisode`. */
  type: "Movie" | "TVEpisode";
  /**
   * The line under the program page title, as the program page state holds it: the kind and genres
   * (`highlight`), then the year and runtime (`extraDetails`).
   */
  highlight: string;
  extraDetails: string;
  /**
   * What the player has loaded: a stream manifest with or without a German subtitle track, or
   * nothing, as before the film is started.
   */
  stream: "german-subtitles" | "no-german-subtitles" | "not-started";
  /** What the image host answers for the key art: a JPEG unless the video says otherwise. */
  poster?: "not-an-image" | "unavailable";
  /** The cues of each one-minute segment, by its start in ms, when the video has its own subtitles. */
  cues?: Record<number, string>;
  /** The films the player page links to, by program id, which open inside the app without a reload. */
  links?: number[];
};

const videos: Video[] = [
  {
    programId: 100001,
    slug: "der-wintergarten",
    title: "Der Wintergarten",
    type: "Movie",
    highlight: "Film • Romantik • Drama",
    extraDetails: "2024 • 2 Min.",
    stream: "german-subtitles",
    links: [100011, 100007],
  },
  {
    programId: 100002,
    slug: "die-nachbarn",
    title: "Die Nachbarn - Folge 1",
    type: "TVEpisode",
    highlight: "Serie • Comedy",
    extraDetails: "2023 • 1 Staffel",
    stream: "german-subtitles",
  },
  {
    programId: 100003,
    slug: "der-fall-morgenrot",
    title: "Der Fall Morgenrot",
    type: "Movie",
    highlight: "Dokumentation • Krimi",
    extraDetails: "2022 • 2 Min.",
    stream: "german-subtitles",
  },
  {
    programId: 100004,
    slug: "sommer-am-see",
    title: "Sommer am See",
    type: "Movie",
    highlight: "Film • Komödie",
    extraDetails: "2 Min.",
    stream: "german-subtitles",
  },
  {
    programId: 100005,
    slug: "nachtzug",
    title: "Nachtzug",
    type: "Movie",
    highlight: "Film",
    extraDetails: "2021 • 2 Min.",
    stream: "german-subtitles",
  },
  {
    programId: 100006,
    slug: "stille-wasser",
    title: "Stille Wasser",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2020 • 2 Min.",
    stream: "no-german-subtitles",
  },
  {
    programId: 100007,
    slug: "spaeter-mal",
    title: "Später mal",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2019 • 2 Min.",
    stream: "not-started",
  },
  {
    programId: 100008,
    slug: "ohne-bild",
    title: "Ohne Bild",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2018 • 2 Min.",
    stream: "german-subtitles",
    poster: "unavailable",
  },
  {
    programId: 100009,
    slug: "falsches-bild",
    title: "Falsches Bild",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2017 • 2 Min.",
    stream: "german-subtitles",
    poster: "not-an-image",
  },
  // A film the mock TMDB has no movie for; "Der Wintergarten" is one it has.
  {
    programId: 100010,
    slug: "im-nebel",
    title: "Im Nebel",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2016 • 2 Min.",
    stream: "german-subtitles",
  },
  // Reached from "Der Wintergarten" inside the app, with subtitles no other film has.
  {
    programId: 100011,
    slug: "das-gewaechshaus",
    title: "Das Gewächshaus",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2023 • 2 Min.",
    stream: "german-subtitles",
    cues: {
      0: cue("00:00:20.000", "00:00:23.000", "Das Gewächshaus gehört jetzt dir."),
      60000: cue("00:01:20.000", "00:01:23.000", "Ich verkaufe es nicht."),
      120000: cue("00:02:15.000", "00:02:17.000", "Dann bleib hier."),
    },
  },
];

/**
 * How a film changed on RTL+ since the tests first captured it, set with `POST /change` and undone by
 * `POST /reset`: its title, genres and subtitles always, and its key art when `keyArt` says so.
 */
type Change = { keyArt?: "new" | "unavailable" };
let changes = new Map<number, Change>();

/** A video as RTL+ shows it now, after any change. */
function current(video: Video): Video {
  const change = changes.get(video.programId);
  if (!change) return video;
  return {
    ...video,
    title: `${video.title} (Neufassung)`,
    highlight: "Film • Drama • Musik",
    poster: change.keyArt === "unavailable" ? "unavailable" : video.poster,
  };
}

/**
 * The RTL+ image host. It serves each program's key art, which the program page's `og:image` points
 * to, under the program id, and the clip's still from the film, which the player page's JSON-LD
 * points to, under the clip id. A program whose key art changed points to its new key art instead.
 */
const IMAGE_HOST = "https://images-fio.rtlde.bedrock.tech";
const IMAGE = /^\/v2\/images\/(\d+)\/raw$/;
const imageUrl = (imageId: number) => `${IMAGE_HOST}/v2/images/${imageId}/raw?format=auto&width=1200&height=630`;

/** Made-up key art: a 40×60 JPEG in one colour. */
const keyArtJpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAA8ACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDz6iiivpzxAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/9k=",
  "base64",
);

/** The id of a program's new key art, after a change. */
const newKeyArtId = (video: Video) => video.programId + 200000;
const keyArtId = (video: Video) =>
  changes.get(video.programId)?.keyArt === "new" ? newKeyArtId(video) : video.programId;

/** Made-up new key art: a 36×54 JPEG in another colour. */
const newKeyArtJpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAA2ACQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDJooorvOIKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigD//2Q==",
  "base64",
);

/** A made-up RTL+ logo, the `og:image` of pages sent to a signed-in visitor: a 48×48 JPEG. */
const LOGO_ID = 1;
const logoJpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAwADADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDIooorkPqAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/2Q==",
  "base64",
);

/** A made-up still from a film: a 64×36 JPEG in another colour. */
const stillJpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAkAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCpRRRWxiFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQB//Z",
  "base64",
);

/** Every video is 2 min 30 s long, so the extension reads three one-minute segments. */
const duration = "PT2M30S";

/**
 * The cues of each one-minute segment, by its start in ms, of every video without
 * subtitles of its own. A cue that crosses into the next minute is in both
 * segments, as in real ones.
 */
const segments: Record<number, string> = {
  0:
    cue("00:00:05.000", "00:00:08.000", "Hast du die Rosen im<br/>Wintergarten gegossen?") +
    cue("00:00:58.000", "00:01:02.000", "Noch nicht, aber"),
  60000:
    cue("00:00:58.000", "00:01:02.000", "Noch nicht, aber") +
    cue("00:01:03.000", "00:01:05.000", "ich mache es gleich."),
  120000: cue("00:02:10.000", "00:02:12.000", "Danke! Bis morgen."),
};

/** The cues of each segment of a changed film. */
const changedSegments: Record<number, string> = {
  0: cue("00:00:10.000", "00:00:12.000", "Der Garten ist leer."),
  60000: cue("00:01:10.000", "00:01:12.000", "Wer hat die Rosen mitgenommen?"),
  120000: cue("00:02:05.000", "00:02:07.000", "Niemand weiß es."),
};

function cue(begin: string, end: string, text: string): string {
  return `<p begin="${begin}" end="${end}"><span>${text.replace("<br/>", "</span><br/><span>")}</span></p>`;
}

/** TTML wrapped in binary data, as the segments of a DASH subtitle track are. */
function segment(cues: string): Buffer {
  const ttml =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="de"><body><div>${cues}</div></body></tt>`;
  return Buffer.concat([Buffer.from([0, 0, 0, 0x2c, 0x6d, 0x64, 0x61, 0x74]), Buffer.from(ttml), Buffer.from([0])]);
}

/**
 * How many media segments the player fetches after the manifest before the film plays: more than
 * the 250 entries of the page's resource timing buffer, as a playing film soon fetches.
 */
const MEDIA_SEGMENTS = 260;
const MEDIA_SEGMENT = /^\/media\/\d+\/segment-\d+\.m4s$/;

const SEGMENT = /^\/subtitles\/(\d+)\/textstream_deu=1000-(\d+)\.dash$/;
const MANIFEST = /^\/streams\/(\d+)\/manifest\.mpd$/;

/**
 * The stream's DASH manifest: an audio track, English subtitles and, when the film has them, German
 * subtitles in one-minute segments, as a segment timeline: two of a minute, then one of 30 s.
 */
function manifest(video: Video): string {
  const textTrack = (lang: string) =>
    `<AdaptationSet id="${lang}" contentType="text" mimeType="application/mp4" lang="${lang}" codecs="stpp.ttml.im1t">` +
    `<Role schemeIdUri="urn:mpeg:dash:role:2011" value="subtitle"/>` +
    `<SegmentTemplate timescale="1000" initialization="/subtitles/${video.programId}/$RepresentationID$.dash" ` +
    `media="/subtitles/${video.programId}/$RepresentationID$-$Time$.dash">` +
    `<SegmentTimeline><S t="0" d="60000" r="1"/><S d="30000"/></SegmentTimeline></SegmentTemplate>` +
    `<Representation id="textstream_${lang}=1000" bandwidth="1000"/></AdaptationSet>`;
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="${duration}"><Period id="1">` +
    `<AdaptationSet id="audio" contentType="audio" mimeType="audio/mp4" lang="deu">` +
    `<SegmentTemplate timescale="48000" media="/audio/${video.programId}/$RepresentationID$-$Time$.dash">` +
    `<SegmentTimeline><S t="0" d="2880000" r="2"/></SegmentTimeline></SegmentTemplate>` +
    `<Representation id="audio=96000"/></AdaptationSet>` +
    textTrack("eng") +
    (video.stream === "german-subtitles" ? textTrack("deu") : "") +
    `</Period></MPD>`
  );
}

/** The cookie of an RTL+ session; the extension tests' browser has one, as the owner is signed in. */
const SESSION_COOKIE = "rtlplus_session";

const programPath = (video: Video) => `/${video.slug}-p_${video.programId}`;
const clipId = (video: Video) => video.programId + 100000;
const playerPath = (video: Video) => `${programPath(video)}/video/${video.slug}-c_${clipId(video)}`;

/** The player page's JSON-LD, which describes the video. */
function videoJsonLd(video: Video) {
  return {
    "@context": "https://schema.org",
    "@type": video.type,
    name: video.title,
    description: `${video.title}: eine ausgedachte Geschichte für die Tests.`,
    duration,
    image: imageUrl(clipId(video)),
  };
}

/** What the player needs to play a video, here or after moving to it inside the app. */
function playable(video: Video) {
  return {
    path: playerPath(video),
    title: video.title,
    jsonLd: videoJsonLd(video),
    manifest: video.stream === "not-started" ? null : `/streams/${video.programId}/manifest.mpd?token=test`,
    media: `/media/${video.programId}/segment-`,
  };
}

/** The page script that plays a film, for a player page and for the overview pages that open one inside the app. */
const playScript = `
    async function play(film) {
      const playback = document.getElementById("playback");
      playback.textContent = "Wiedergabe gestoppt";
      if (!film.manifest) return;
      await (await fetch(film.manifest)).text();
      const segments = Array.from({ length: ${MEDIA_SEGMENTS} }, (_, index) => fetch(film.media + index + ".m4s"));
      await Promise.all(segments.map(async (segment) => (await segment).arrayBuffer()));
      playback.textContent = "Wiedergabe läuft";
    }`;

/** The film's JSON-LD, its heading and the player. */
const playerContent = (video: Video) =>
  `<script id="video" type="application/ld+json">${JSON.stringify(videoJsonLd(video))}</script>
   <h1>${video.title}</h1><video></video><p id="playback">Wiedergabe gestoppt</p>`;

/**
 * A player page. When the film starts, the player loads the stream's manifest, then its media
 * segments, and only then shows that it plays. Its links to other films open them inside the app,
 * as RTL+ does: the address, the JSON-LD, the heading and the playback change without a reload, and
 * the other film starts.
 */
function playerPage(video: Video): string {
  const links = (video.links ?? []).map((programId) => current(videos.find((other) => other.programId === programId)!));
  const player = `<script>${playScript}
    for (const link of document.querySelectorAll("a[data-film]")) {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        const film = JSON.parse(link.dataset.film);
        history.pushState(null, "", film.path);
        document.getElementById("video").textContent = JSON.stringify(film.jsonLd);
        document.querySelector("h1").textContent = film.title;
        document.title = film.title;
        void play(film);
      });
    }
    void play(${JSON.stringify(playable(video))});
  </script>`;
  const nav = links
    .map((other) => `<a href="${playerPath(other)}" data-film="${escapeAttribute(JSON.stringify(playable(other)))}">${other.title}</a>`)
    .join("");
  return page(
    video.title,
    `<script type="application/ld+json">${JSON.stringify({ "@type": "WebPage", name: "RTL+" })}</script>`,
    `${playerContent(video)}<nav>${nav}</nav>${player}`,
  );
}

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

const film = (programId: number) => current(videos.find((video) => video.programId === programId)!);
const picture = (video: Video, alt = "") => `<picture><img src="${imageUrl(keyArtId(video))}" alt="${alt}"></picture>`;

// The shapes RTL+ shows a film in. Its generated class names are of no use to the extension, so only
// the elements matter: where the picture is, and where the link.

/** A poster: the link is around the picture. */
const posterCard = (video: Video) =>
  `<article class="poster" aria-label="${video.title}"><a href="${programPath(video)}" aria-label="${video.title}">${picture(video)}</a></article>`;

/** A "Top 10" poster, which starts right of its rank and below the card's corner. */
const topCard = (video: Video, rank: number) =>
  `<article class="top" aria-label="${video.title}"><a href="${programPath(video)}" aria-label="${video.title}"><b>${rank}</b><div>${picture(video)}</div></a></article>`;

/** A wide "continue watching" card: the link opens the player inside the app and lies beside the picture. */
const wideCard = (video: Video) =>
  `<article class="wide" aria-label="${video.title}"><div>${picture(video)}</div><div><a href="${playerPath(video)}" data-app-link>${video.title}</a></div></article>`;

/** The large header: no article, a picture of the title over the key art, and the link among the buttons. */
const largeHeader = (video: Video) =>
  `<section class="header" aria-label="${video.title}"><div><div>${picture(video, video.title)}</div></div>
   <div><a href="${playerPath(video)}">Jetzt ansehen</a> <button type="button">Merken</button></div></section>`;

const row = (title: string, cards: string[]) =>
  `<section aria-label="${title}"><h2>${title}</h2><div class="row">${cards.join("")}</div></section>`;

/** The text links at the bottom of a page, all in one block without a picture. */
const textLinks = (programIds: number[]) =>
  `<footer><nav aria-label="Beliebte Filme">${programIds
    .map(film)
    .map((video) => `<a href="${programPath(video)}">${video.title}</a>`)
    .join(" ")}</nav></footer>`;

const FOOTER_FILMS = [100001, 100007, 100010];

const overviewStyle = `<style>
  body { margin: 0; padding: 24px 40px; background: #0b0f1a; color: #fff; font: 16px/1.5 sans-serif; }
  a { color: inherit; } h2 { font-size: 20px; margin: 24px 0 12px; } footer { margin-top: 32px; }
  .row { display: flex; gap: 16px; } article, .header { position: relative; }
  img { display: block; width: 100%; height: 100%; object-fit: cover; } picture { display: block; height: 100%; }
  .poster { width: 160px; height: 240px; } .poster a { display: block; height: 100%; }
  .wide { width: 320px; } .wide > div:first-child { height: 180px; }
  .top { width: 220px; height: 240px; } .top b { position: absolute; left: 0; bottom: 0; font-size: 96px; line-height: 1; }
  .top a { display: block; padding: 24px 0 0 56px; } .top a > div { width: 162px; height: 216px; }
  .header { height: 320px; padding: 24px; box-sizing: border-box; background: linear-gradient(90deg, #14213d, #3d5a80);
    display: flex; flex-direction: column; justify-content: end; gap: 16px; }
  .header picture { width: 240px; height: 120px; }
</style>`;

/** The films on "continue watching" cards. */
const WATCHED_FILMS = [100011, 100004];

/** The pages with film cards, by path. The app moves between them without a reload. */
function overviewPages(): Record<string, string> {
  return {
    "/": `<h1>Startseite</h1><a href="/filme" data-app-link>Alle Filme</a>
      ${row("Weiterschauen", WATCHED_FILMS.map(film).map(wideCard))}
      ${row("Neu im Programm", [100001, 100010, 100005].map(film).map(posterCard))}
      <button type="button" data-add>Mehr laden</button> <button type="button" data-change>Weiterblättern</button>
      ${row("Top 10", [100001, 100003].map(film).map((video, index) => topCard(video, index + 1)))}
      ${textLinks(FOOTER_FILMS)}`,
    "/filme": `<h1>Filme</h1><a href="/" data-app-link>Zur Startseite</a>
      ${largeHeader(film(100003))}
      ${row("Drama", [100006, 100010].map(film).map(posterCard))}
      ${textLinks(FOOTER_FILMS)}`,
  };
}

/**
 * An overview page, such as the start page. "Mehr laden" adds a card to the posters, and
 * "Weiterblättern" turns the first poster into another film by changing the card's own elements, as
 * React does. A "continue watching" card opens its film's player, which starts the film.
 */
function overviewPage(path: string): string {
  const next = film(100010);
  const watched = WATCHED_FILMS.map(film);
  const pages = {
    ...overviewPages(),
    ...Object.fromEntries(watched.map((video) => [playerPath(video), playerContent(video)])),
  };
  const playables = Object.fromEntries(watched.map((video) => [playerPath(video), playable(video)]));
  const script = `<script>${playScript}
    const pages = ${scriptJson(pages)};
    const playables = ${scriptJson(playables)};
    const main = document.querySelector("main");
    const show = () => {
      main.innerHTML = pages[location.pathname];
      if (playables[location.pathname]) void play(playables[location.pathname]);
    };
    addEventListener("popstate", show);
    main.addEventListener("click", ({ target }) => {
      const posters = main.querySelector('[aria-label="Neu im Programm"] .row');
      if (target.matches("[data-add]")) posters.insertAdjacentHTML("beforeend", ${scriptJson(posterCard(film(100006)))});
      if (target.matches("[data-change]")) {
        const card = posters.querySelector("article");
        const link = card.querySelector("a");
        card.setAttribute("aria-label", ${scriptJson(next.title)});
        link.setAttribute("aria-label", ${scriptJson(next.title)});
        link.setAttribute("href", ${scriptJson(programPath(next))});
        card.querySelector("img").setAttribute("src", ${scriptJson(imageUrl(keyArtId(next)))});
      }
    });
    main.addEventListener("click", (event) => {
      const link = event.target.closest("[data-app-link]");
      if (!link) return;
      event.preventDefault();
      history.pushState(null, "", link.getAttribute("href"));
      show();
    });
  </script>`;
  return page("RTL+", overviewStyle, `<main>${pages[path]}</main>${script}`);
}

/** JSON that can stand in a script element, whatever markup it holds. */
const scriptJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

/**
 * A program page. The app renders it in the browser from the state embedded in a script, so the
 * line under the title is only in that state. Sent without an RTL+ session, its `og:image` is the
 * program's key art; to a signed-in visitor RTL+ sends the RTL+ logo there instead.
 */
function programPage(video: Video, signedIn: boolean): string {
  const item = { itemContent: { title: null, highlight: video.highlight, extraDetails: video.extraDetails } };
  const block = { content: { contentTemplateId: "Jumbotron", items: [item] } };
  const reduxState = { layout: { layouts: { main: { program: { [video.programId]: { blocks: [block] } } } } } };
  const state = { __reduxState: JSON.stringify(reduxState), __tanstackQueryState: { queries: [] } };
  const script = `<script>\n(function (root) {\nroot.__dehydratedState = ${JSON.stringify(state)};\n}(this));\n</script>`;
  const image = `<meta property="og:image" content="${imageUrl(signedIn ? LOGO_ID : keyArtId(video))}">`;
  return page(
    video.title,
    image + script + overviewStyle,
    `<main><h1>${video.title}</h1>${largeHeader(video)}${textLinks(FOOTER_FILMS)}</main>`,
  );
}

function page(title: string, head: string, body: string): string {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`;
}

/**
 * The cache headers RTL+ sends with a program page. `vary` leaves out the cookie the page depends
 * on, so for ten minutes the browser may answer a request without the session with the signed-in page.
 */
const PROGRAM_PAGE_CACHING = { "cache-control": "max-age=600", vary: "Accept-Encoding" };

/** Paths requested since the last reset, so a test can check what the extension fetched. */
let requests: string[] = [];

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (request.method === "GET" && pathname === "/health") return send(response, 200, "text/plain", "ok");
  if (request.method === "POST" && pathname === "/reset") {
    requests = [];
    changes = new Map();
    return send(response, 204, "text/plain", "");
  }
  if (request.method === "POST" && pathname === "/change") {
    const { programId, keyArt } = JSON.parse(await text(request)) as Change & { programId: number };
    if (!videos.some((video) => video.programId === programId)) return send(response, 404, "text/plain", "No such film");
    changes.set(programId, { keyArt });
    return send(response, 204, "text/plain", "");
  }
  if (request.method === "GET" && pathname === "/requests") {
    return send(response, 200, "application/json", JSON.stringify(requests));
  }

  requests.push(pathname);
  if (pathname === "/" || pathname === "/filme") return send(response, 200, "text/html", overviewPage(pathname));
  for (const video of videos.map(current)) {
    if (pathname === playerPath(video)) return send(response, 200, "text/html", playerPage(video));
    if (pathname === programPath(video)) {
      const signedIn = (request.headers.cookie ?? "").includes(`${SESSION_COOKIE}=`);
      return send(response, 200, "text/html", programPage(video, signedIn), PROGRAM_PAGE_CACHING);
    }
  }
  // The image host allows any origin, so the player page can fetch an image.
  const cors = { "access-control-allow-origin": "*" };
  const imageId = Number(IMAGE.exec(pathname)?.[1]);
  const keyArtOf = videos.map(current).find((video) => video.programId === imageId);
  if (keyArtOf) {
    if (keyArtOf.poster === "unavailable") return send(response, 503, "text/plain", "Service unavailable", cors);
    if (keyArtOf.poster === "not-an-image") {
      return send(response, 200, "text/html", page("Fehler", "", "<h1>Kein Bild</h1>"), cors);
    }
    return send(response, 200, "image/jpeg", keyArtJpeg, cors);
  }
  if (videos.some((video) => clipId(video) === imageId)) return send(response, 200, "image/jpeg", stillJpeg, cors);
  if (videos.some((video) => newKeyArtId(video) === imageId)) {
    return send(response, 200, "image/jpeg", newKeyArtJpeg, cors);
  }
  if (imageId === LOGO_ID) return send(response, 200, "image/jpeg", logoJpeg, cors);
  const streamOf = videos.find((video) => video.programId === Number(MANIFEST.exec(pathname)?.[1]));
  if (streamOf && streamOf.stream !== "not-started") {
    return send(response, 200, "application/dash+xml", manifest(streamOf));
  }
  if (MEDIA_SEGMENT.test(pathname)) return send(response, 200, "video/mp4", Buffer.alloc(16));
  // A video without subtitles of its own has the shared ones, until it is changed.
  const [, segmentProgramId, segmentStart] = SEGMENT.exec(pathname) ?? [];
  const segmentsOf = videos.find((video) => video.programId === Number(segmentProgramId));
  const cues = (changes.has(Number(segmentProgramId)) ? changedSegments : (segmentsOf?.cues ?? segments))[Number(segmentStart)];
  if (cues) return send(response, 200, "application/octet-stream", segment(cues));
  send(response, 404, "text/plain", "Not found");
});

async function text(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

function send(
  response: ServerResponse,
  status: number,
  type: string,
  body: string | Buffer,
  headers: Record<string, string> = {},
): void {
  response.writeHead(status, { "content-type": type === "text/html" ? "text/html; charset=utf-8" : type, ...headers });
  response.end(body);
}

// test-pod.yaml sets the in-pod port.
const port = Number(process.env.PORT);
server.listen(port, () => console.log(`Mock RTL+ listening on port ${port}`));
