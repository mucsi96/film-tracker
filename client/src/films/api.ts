import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { fetchApi } from "@/lib/api"
import type { FilmFilters } from "./filters"

/** The CEFR levels, easiest first. */
export const cefrLevels = ["A1", "A2", "B1", "B2", "C1", "C2"] as const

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
  /**
   * The ranks a viewer must know up to, to know 95% and 98% of the film's
   * words; `null` when the film is not scored.
   */
  vocabulary95: number | null
  vocabulary98: number | null
  /** Derived from `vocabulary95`; `null` when the film is not scored. */
  cefrLevel: (typeof cefrLevels)[number] | null
  /** The number of distinct lemmas the film was scored from; `null` when none are stored. */
  wordCount: number | null
  /**
   * How many of those lemmas Learn Language knows; `null` without lemmas,
   * without a chosen source group, or when Learn Language could not be asked.
   */
  knownWordCount: number | null
}

export function useFilms(filters: FilmFilters) {
  return useQuery({
    queryKey: ["films", filters],
    queryFn: () => fetchApi<Film[]>(`/api/films?${toSearchParams(filters)}`),
    // Keeps the current list on screen while the next search loads.
    placeholderData: keepPreviousData,
  })
}

/** Genres linked to at least one film, sorted. */
export function useGenres() {
  return useQuery({
    queryKey: ["genres"],
    queryFn: () => fetchApi<string[]>("/api/genres"),
  })
}

/** The page URL and the API share these parameters; defaults are left out. */
export function toSearchParams({
  q,
  genre,
  level,
  from,
  to,
  sort,
}: FilmFilters): URLSearchParams {
  return new URLSearchParams([
    ...(q ? [["q", q]] : []),
    ...(genre ? [["genre", genre]] : []),
    ...(level ? [["level", level]] : []),
    ...(from ? [["from", from]] : []),
    ...(to ? [["to", to]] : []),
    ...(sort !== "captured" ? [["sort", sort]] : []),
  ])
}
