import { navigate, useSearch } from "@/lib/location"
import { toSearchParams } from "./api"

/** The orders the film list can be shown in. */
export const sorts = [
  "captured",
  "easiest",
  "hardest",
  "newest",
  "oldest",
] as const

export type Sort = (typeof sorts)[number]

/**
 * The search text, genre and sort of the film list. Empty means not set;
 * `captured` is the default sort.
 */
export type FilmFilters = { q: string; genre: string; sort: Sort }

/**
 * The filters live in the page URL, so a reload or a shared link shows the
 * same list. Changing them replaces the history entry instead of adding one
 * per keystroke.
 */
export function useFilmFilters(): [
  FilmFilters,
  (filters: FilmFilters) => void,
] {
  const params = new URLSearchParams(useSearch())
  const filters = {
    q: params.get("q") ?? "",
    genre: params.get("genre") ?? "",
    sort: toSort(params.get("sort")),
  }
  return [filters, setFilters]
}

/** An unknown sort in a hand-written URL falls back to the default. */
function toSort(value: string | null): Sort {
  return sorts.find((sort) => sort === value) ?? "captured"
}

function setFilters(filters: FilmFilters): void {
  const query = toSearchParams(filters).toString()
  navigate(`${window.location.pathname}${query ? `?${query}` : ""}`, {
    replace: true,
  })
}
