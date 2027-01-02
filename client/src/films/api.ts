import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { fetchApi } from "@/lib/api"
import type { FilmFilters } from "./filters"

/** A film as the list shows it: metadata only, never subtitles. */
export type Film = {
  id: string
  title: string
  year: number
  description: string | null
  durationSeconds: number | null
  genres: string[]
  /** Actor names in billing order. */
  cast: string[]
  /** The outcome of the film's latest TMDB cast lookup; `pending` if it never finished. */
  castLookup: "pending" | "found" | "notFound" | "failed"
  /** The film's RTL+ detail page. */
  rtlUrl: string
  /** Changes whenever the poster does; `null` when the film has none. */
  posterUrl: string | null
  /** The number of distinct lemmas stored for the film; `null` when none are. */
  wordCount: number | null
  /**
   * How many of those lemmas Learn Language knows; `null` without lemmas,
   * without a chosen source group, or when Learn Language could not be asked.
   */
  knownWordCount: number | null
  /** When the film was marked as watched, in ISO 8601; `null` when it is not watched. */
  watchedAt: string | null
  /** Whether the film is being watched; never true together with a `watchedAt`. */
  watching: boolean
}

/** A film's statuses in the order they are offered, with their names. */
export const statusLabels = {
  notWatched: "Not watched",
  watching: "Watching",
  watched: "Watched",
} as const

export type FilmStatus = keyof typeof statusLabels

export function filmStatus({ watching, watchedAt }: Film): FilmStatus {
  if (watching) return "watching"
  return watchedAt === null ? "notWatched" : "watched"
}

/**
 * The films that match the filters, watched or not: `filterByWatched` applies
 * the watched filter, so changing that one does not load them again.
 */
export function useFilms(filters: FilmFilters) {
  const query = toSearchParams(filters).toString()
  return useQuery({
    queryKey: ["films", query],
    queryFn: () => fetchApi<Film[]>(`/api/films?${query}`),
    // Keeps the current list on screen while the next search loads.
    placeholderData: keepPreviousData,
  })
}

/** A film's change of status; `from` is the status it has once earlier changes are saved. */
type StatusChange = { filmId: string; from: FilmStatus; to: FilmStatus }

/**
 * Changes a film's status. Stays pending until the films have loaded again,
 * so the change shows once it is saved. Changes are saved one after the other,
 * so the last one chosen wins.
 */
export function useSetStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    scope: { id: "film-status" },
    mutationFn: ({ filmId, from, to }: StatusChange) =>
      // The API has no "not watched" to set, only the current status to undo.
      to === "notWatched"
        ? fetchApi<void>(`/api/films/${filmId}/${from}`, { method: "DELETE" })
        : fetchApi<void>(`/api/films/${filmId}/${to}`, { method: "PUT" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["films"] }),
  })
}

/** Genres linked to at least one film, sorted. */
export function useGenres() {
  return useQuery({
    queryKey: ["genres"],
    queryFn: () => fetchApi<string[]>("/api/genres"),
  })
}

/**
 * The parameters the page URL and the API share; defaults are left out. The
 * watched filter is only in the page URL.
 */
export function toSearchParams({
  q,
  genre,
  from,
  to,
  sort,
}: FilmFilters): URLSearchParams {
  return new URLSearchParams([
    ...(q ? [["q", q]] : []),
    ...(genre ? [["genre", genre]] : []),
    ...(from ? [["from", from]] : []),
    ...(to ? [["to", to]] : []),
    ...(sort !== "captured" ? [["sort", sort]] : []),
  ])
}
