import { navigate, useSearch } from "@/lib/location"
import { toSearchParams } from "./api"

/** The orders the film list can be shown in, with their names in the sort control. */
export const sortLabels = {
  captured: "Recently captured",
  newest: "Newest",
  oldest: "Oldest",
  mostKnown: "Most known",
  leastKnown: "Least known",
} as const

/** The sorts by known share, which need Learn Language source groups. */
export const knownSorts: readonly Sort[] = ["mostKnown", "leastKnown"]

export type Sort = keyof typeof sortLabels

const sorts = Object.keys(sortLabels) as Sort[]

/**
 * The search text, genre, year range (`from` and `to`, both included) and
 * sort of the film list. Empty means not set; `captured` is the default sort.
 */
export type FilmFilters = {
  q: string
  genre: string
  from: string
  to: string
  sort: Sort
}

/** The filters emptied, keeping the sort. */
export function clearFilters({ sort }: FilmFilters): FilmFilters {
  return { q: "", genre: "", from: "", to: "", sort }
}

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
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    sort: toSort(params.get("sort")),
  }
  return [filters, setFilters]
}

/**
 * An unknown sort in a hand-written URL, or one of the removed difficulty
 * sorts in an old link, falls back to the default.
 */
function toSort(value: string | null): Sort {
  return sorts.find((sort) => sort === value) ?? "captured"
}

function setFilters(filters: FilmFilters): void {
  const query = toSearchParams(filters).toString()
  navigate(`${window.location.pathname}${query ? `?${query}` : ""}`, {
    replace: true,
  })
}
