import { keepPreviousData, useQuery } from "@tanstack/react-query"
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
}

export function useFilms(filters: FilmFilters) {
  return useQuery({
    queryKey: ["films", filters],
    queryFn: () => getJson<Film[]>(`/api/films?${toSearchParams(filters)}`),
    // Keeps the current list on screen while the next search loads.
    placeholderData: keepPreviousData,
  })
}

/** Genres linked to at least one film, sorted. */
export function useGenres() {
  return useQuery({
    queryKey: ["genres"],
    queryFn: () => getJson<string[]>("/api/genres"),
  })
}

export function toSearchParams({ q, genre }: FilmFilters): URLSearchParams {
  return new URLSearchParams([
    ...(q ? [["q", q]] : []),
    ...(genre ? [["genre", genre]] : []),
  ])
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path)
  if (!response.ok) {
    throw new Error(`${path} answered ${response.status}`)
  }
  return response.json()
}
