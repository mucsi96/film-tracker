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

/** The columns the list can be sorted by. */
export type SortColumn = "year" | "level"

type Direction = "ascending" | "descending"

/**
 * Each sortable column's sort per direction, listed in click order: the first
 * click gives the more useful one, the second reverses it.
 */
const columnSorts: Record<SortColumn, [Direction, Sort][]> = {
  year: [
    ["descending", "newest"],
    ["ascending", "oldest"],
  ],
  level: [
    ["ascending", "easiest"],
    ["descending", "hardest"],
  ],
}

/**
 * The sort after clicking a column's header: its first order, then the
 * reverse, then back to the default. Another column's sort starts over.
 */
export function nextSort(column: SortColumn, current: Sort): Sort {
  const orders = columnSorts[column].map(([, sort]) => sort)
  const index = orders.indexOf(current)
  return index === -1 ? orders[0] : (orders[index + 1] ?? "captured")
}

/** How a column is sorted, for `aria-sort`; `undefined` when it is not. */
export function sortDirection(
  column: SortColumn,
  sort: Sort
): Direction | undefined {
  return columnSorts[column].find(([, columnSort]) => columnSort === sort)?.[0]
}

/**
 * The search text, genre, CEFR level, year range (`from` and `to`, both
 * included) and sort of the film list. Empty means not set; `captured` is the
 * default sort.
 */
export type FilmFilters = {
  q: string
  genre: string
  level: string
  from: string
  to: string
  sort: Sort
}

/** The filters emptied, keeping the sort. */
export function clearFilters({ sort }: FilmFilters): FilmFilters {
  return { q: "", genre: "", level: "", from: "", to: "", sort }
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
    level: params.get("level") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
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
