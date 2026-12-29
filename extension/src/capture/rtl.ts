// What the extension needs to know about RTL+ pages and subtitles to capture a film and to find the
// images of films, as pure functions over strings and documents. The collector, the badges and the
// service worker only fetch, show and pass the results along.

export type PlayerUrl = {
  programId: number;
  /** The player page address without query or fragment. */
  url: string;
  /** The program page, which shows the year and the genres. */
  programUrl: string;
};

export type VideoKind = "film" | "series" | "unknown";

export type FilmMetadata = {
  title: string;
  description?: string;
  durationSeconds?: number;
  posterUrl?: string;
  year: number;
  genres: string[];
};

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export type Cue = { startMs: number; endMs: number; text: string };

/** A poster image as the API takes it: its content type and its bytes in base64. */
export type Poster = { contentType: "image/jpeg"; data: string };

/** A capture as `POST /api/extension/films` takes it: the poster's image instead of its address. */
export type Capture = Omit<FilmMetadata, "posterUrl"> & {
  kind: "film";
  programId: number;
  url: string;
  poster?: Poster;
  cues: Cue[];
};

const PLAYER_PATH = /^\/([^/]+-p_(\d+))\/video\/[^/]+-c_\d+$/;

/** Reads a player page address: `https://plus.rtl.de/<slug>-p_<programId>/video/<slug>-c_<clipId>`. */
export function parsePlayerUrl(address: string): PlayerUrl | null {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || url.host !== "plus.rtl.de") return null;
  const match = PLAYER_PATH.exec(url.pathname);
  if (!match) return null;
  return {
    programId: Number(match[2]),
    url: url.origin + url.pathname,
    programUrl: `${url.origin}/${match[1]}`,
  };
}

const PROGRAM_PATH = /^\/[^/]+-p_(\d+)$/;

/** The program a link leads to, when it leads to a program page or a player page. */
function linkedProgramId(link: Element): number | null {
  const url = URL.parse(link.getAttribute("href") ?? "", "https://plus.rtl.de");
  if (url?.host !== "plus.rtl.de") return null;
  const match = PROGRAM_PATH.exec(url.pathname);
  return match ? Number(match[1]) : (parsePlayerUrl(url.href)?.programId ?? null);
}

/**
 * Finds the images of programs on an RTL+ page: the element around each image's `picture`, with the
 * program id. RTL+'s class names are generated, so a program's card or header is recognized by its
 * content: the smallest element around a program's link that has a picture, as long as it links to
 * no other program. Text links share one block, so the smallest such element around them holds many
 * programs, and they have no image.
 */
export function filmImages(root: ParentNode): Map<Element, number> {
  const programIds = new Map<Element, number>();
  for (const link of root.querySelectorAll("a[href]")) {
    const programId = linkedProgramId(link);
    if (programId !== null) programIds.set(link, programId);
  }
  // Links in the same block share an entry, so a block of many text links is looked at only once.
  const cards = new Map([...programIds].map(([link, programId]) => [closestWithPicture(link), programId]));

  const images = new Map<Element, number>();
  for (const [card, programId] of cards) {
    const frame = card?.querySelector("picture")?.parentElement;
    if (!card || !frame) continue;
    const links = [card, ...card.querySelectorAll("a[href]")];
    if (links.every((link) => (programIds.get(link) ?? programId) === programId)) images.set(frame, programId);
  }
  return images;
}

function closestWithPicture(link: Element): Element | null {
  let element: Element | null = link;
  while (element && !element.querySelector("picture")) element = element.parentElement;
  return element;
}

const DURATION = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/;

/** Reads a duration such as `PT1H25M57S` as seconds. */
export function parseDuration(iso: string): number | null {
  const match = DURATION.exec(iso);
  if (!match || iso === "PT") return null;
  const [hours = 0, minutes = 0, seconds = 0] = match.slice(1).map((part) => Number(part ?? 0));
  return hours * 3600 + minutes * 60 + seconds;
}

type JsonLd = Record<string, unknown>;

/**
 * Tells a film from a series episode. A film needs both the player page's JSON-LD (`Movie`) and the
 * program page line (`Film`) to say so; an episode's JSON-LD is a `TVEpisode`. Anything else is
 * unknown.
 */
export function videoKind(player: Document, program: Document, programId: number): VideoKind {
  const type = videoJsonLd(player)?.["@type"];
  if (type === "TVEpisode") return "series";
  return type === "Movie" && programLine(program, programId)?.kind === "Film" ? "film" : "unknown";
}

/** Reads a film's metadata, or says why the video cannot be captured as a film. */
export function filmMetadata(player: Document, program: Document, programId: number): Result<FilmMetadata> {
  const kind = videoKind(player, program, programId);
  if (kind === "series") return { ok: false, error: "Series are not supported yet, only films." };
  if (kind === "unknown") return { ok: false, error: "Could not tell whether this video is a film." };

  // A film always has JSON-LD and a program line, or videoKind would not have said so.
  const video = videoJsonLd(player) as JsonLd;
  const line = programLine(program, programId) as ProgramLine;

  const title = text(video.name);
  if (!title) {
    return { ok: false, error: "Capture failed: the title could not be read from the RTL+ player page." };
  }
  const missing = [line.year === undefined && "the year", line.genres.length === 0 && "the genre"].filter(Boolean);
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Capture failed: ${missing.join(" and ")} could not be read from the RTL+ program page.`,
    };
  }

  const description = text(video.description);
  const durationSeconds = typeof video.duration === "string" ? parseDuration(video.duration) : null;
  // The JSON-LD image is a still from the film; the program page's og:image is the key art.
  const posterUrl = text(program.querySelector('meta[property="og:image"]')?.getAttribute("content"));
  return {
    ok: true,
    value: {
      title,
      ...(description && { description }),
      ...(durationSeconds && { durationSeconds }),
      ...(posterUrl && { posterUrl }),
      year: line.year as number,
      genres: line.genres,
    },
  };
}

/** The JSON-LD that describes the video; a page has other JSON-LD blocks too. */
function videoJsonLd(player: Document): JsonLd | null {
  for (const script of player.querySelectorAll('script[type="application/ld+json"]')) {
    const item = parseJson(script.textContent ?? "");
    if (isObject(item) && (item["@type"] === "Movie" || item["@type"] === "TVEpisode")) return item;
  }
  return null;
}

type ProgramLine = { kind: string; year?: number; genres: string[] };

const YEAR = /^\d{4}$/;
const RUNTIME = /\b(Std|Min)\.$/;

/**
 * Reads the line under the program page title, such as `Film • Romantik • 2025 • 1 Std. 25 Min.`:
 * the kind, then the genres, the year and the runtime.
 */
function programLine(program: Document, programId: number): ProgramLine | null {
  const header = programHeader(program, programId);
  const [kind, ...rest] = [text(header?.highlight), text(header?.extraDetails)]
    .filter(Boolean)
    .join(" • ")
    .split("•")
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (!kind) return null;
  const year = rest.find((part) => YEAR.test(part));
  return {
    kind,
    ...(year && { year: Number(year) }),
    genres: rest.filter((part) => part !== year && !RUNTIME.test(part)),
  };
}

const DEHYDRATED_STATE = /root\.__dehydratedState = (\{.*\});\s*$/m;

/**
 * The first item of a program page, which holds the line under the title: the kind and genres
 * (`highlight`, `Film • Romantik`) and the year and runtime (`extraDetails`, `2025 • 1 Std. 25 Min.`).
 * RTL+ renders the page in the browser from state the server embeds in a script, and to a signed-in
 * visitor it sends no HTML for the line at all, so it is read from that state.
 */
function programHeader(program: Document, programId: number): JsonLd | null {
  for (const script of program.querySelectorAll("script:not([src])")) {
    const match = DEHYDRATED_STATE.exec(script.textContent ?? "");
    if (!match) continue;
    const state = parseJson(match[1]);
    const redux = isObject(state) && typeof state.__reduxState === "string" ? parseJson(state.__reduxState) : null;
    const path = ["layout", "layouts", "main", "program", String(programId), "blocks", 0, "content", "items", 0];
    const item = at(redux, path);
    return isObject(item) && isObject(item.itemContent) ? item.itemContent : null;
  }
  return null;
}

/** The value at a path of object keys and array indexes, or undefined where the path breaks off. */
function at(value: unknown, path: (string | number)[]): unknown {
  return path.reduce<unknown>(
    (current, key) => (isObject(current) || Array.isArray(current) ? (current as Record<string, unknown>)[key] : undefined),
    value,
  );
}

const CLOCK_TIME = /^(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/;

/**
 * Reads the cues of a subtitle segment: TTML inside binary data. Line breaks become spaces,
 * whitespace is collapsed and cues without text are dropped.
 */
export function parseSegment(segment: string): Cue[] {
  const start = segment.indexOf("<?xml");
  const end = segment.lastIndexOf("</tt>");
  if (start < 0 || end < 0) return [];
  const ttml = new DOMParser().parseFromString(segment.slice(start, end + "</tt>".length), "application/xml");
  if (ttml.getElementsByTagName("parsererror").length > 0) throw new Error("Unreadable subtitle segment");
  return [...ttml.getElementsByTagNameNS("*", "p")]
    .map((p) => ({
      startMs: clockTimeMs(p.getAttribute("begin")),
      endMs: clockTimeMs(p.getAttribute("end")),
      text: textOf(p).replace(/\s+/g, " ").trim(),
    }))
    .filter((cue) => cue.text !== "");
}

function clockTimeMs(time: string | null): number {
  const match = CLOCK_TIME.exec(time ?? "");
  if (!match) throw new Error(`Unsupported subtitle time "${time}"`);
  const [hours, minutes, seconds, fraction = "0"] = match.slice(1);
  return (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000 + Math.round(Number(`0.${fraction}`) * 1000);
}

function textOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (node.nodeType === Node.ELEMENT_NODE && (node as Element).localName === "br") return " ";
  return [...node.childNodes].map(textOf).join("");
}

const GERMAN = /^(de|deu|ger)(-|$)/i;

/**
 * Lists the segments of the film's German subtitle track from its DASH manifest: the text track in
 * German, whose segment template (`…-$RepresentationID$-$Time$.dash`) is filled in from its segment
 * timeline. Addresses are resolved against the manifest's address. Null when the film has no German
 * subtitles.
 */
export function subtitleSegmentUrls(manifest: string, manifestAddress: string): string[] | null {
  const mpd = new DOMParser().parseFromString(manifest, "application/xml");
  if (mpd.getElementsByTagName("parsererror").length > 0) throw new Error("the film's stream manifest could not be read.");
  const track = [...mpd.getElementsByTagNameNS("*", "AdaptationSet")].find(
    (set) => set.getAttribute("contentType") === "text" && GERMAN.test(set.getAttribute("lang") ?? ""),
  );
  if (!track) return null;

  const id = track.getElementsByTagNameNS("*", "Representation")[0]?.getAttribute("id");
  const template = track.getElementsByTagNameNS("*", "SegmentTemplate")[0];
  const media = template?.getAttribute("media");
  const times = template && segmentTimes(template);
  if (!id || !media || !times) throw new Error("the German subtitle track of the film's stream could not be read.");
  return times.map((time) => new URL(media.replaceAll("$RepresentationID$", id).replaceAll("$Time$", String(time)), manifestAddress).href);
}

/**
 * The start times of a segment template's segments, from its timeline: each `S` is a segment of
 * duration `d` starting at `t` (or where the previous one ended), repeated `r` more times.
 */
function segmentTimes(template: Element): number[] | null {
  const entries = [...template.getElementsByTagNameNS("*", "S")];
  if (entries.length === 0) return null;
  const times: number[] = [];
  let next = 0;
  for (const entry of entries) {
    const start = Number(entry.getAttribute("t") ?? next);
    const duration = Number(entry.getAttribute("d"));
    const repeat = Number(entry.getAttribute("r") ?? 0);
    if (!Number.isInteger(start) || !(duration > 0) || !Number.isInteger(repeat) || repeat < 0) return null;
    for (let i = 0; i <= repeat; i++) times.push(start + i * duration);
    next = start + (repeat + 1) * duration;
  }
  return times;
}

/**
 * Builds the capture to submit: the film, its poster when there is one, and every cue once,
 * ordered by start then end. Segments overlap at their edges, so the same cue can arrive more than
 * once.
 */
export function capturePayload(
  page: PlayerUrl,
  { posterUrl: _, ...metadata }: FilmMetadata,
  segments: Cue[][],
  poster?: Poster,
): Capture {
  const unique = new Map(segments.flat().map((cue) => [`${cue.startMs}:${cue.endMs}:${cue.text}`, cue]));
  const cues = [...unique.values()].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return { kind: "film", programId: page.programId, url: page.url, ...metadata, ...(poster && { poster }), cues };
}

function parseJson(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is JsonLd {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}
