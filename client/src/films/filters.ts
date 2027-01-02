import { navigate, useSearch } from "@/lib/location"
import { toSearchParams, type Film } from "./api"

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

/** Which films the watched filter lists, with their names in its control. */
export const watchedLabels = {
  no: "Not watched",
  yes: "Watched",
  all: "All films",
} as const

export type WatchedFilter = keyof typeof watchedLabels

const watchedFilters = Object.keys(watchedLabels) as WatchedFilter[]

/**
 * The search text, genre, year range (`from` and `to`, both included), watched
 * filter and sort of the film list. Empty means not set; `no` is the default
 * watched filter and `captured` the default sort.
 */
export type FilmFilters = {
  q: string
  genre: string
  from: string
  to: string
  watched: WatchedFilter
  sort: Sort
}

/** The filters back at their defaults, keeping the sort. */
export function clearFilters({ sort }: FilmFilters): FilmFilters {
  return { q: "", genre: "", from: "", to: "", watched: "no", sort }
}

/**
 * The films as the list shows them: those the watched filter lets through, with
 * the films being watched first and the API's order within both parts. The API
 * applies the other filters, but not this one: with the watched films in its
 * response, a film's details stay open when the filter hides it, and the list
 * can tell when only watched films match.
 */
export function toListedFilms(films: Film[], watched: WatchedFilter): Film[] {
  const matching = films.filter(
    ({ watchedAt }) =>
      watched === "all" || (watchedAt !== null) === (watched === "yes")
  )
  return [
    ...matching.filter(({ watching }) => watching),
    ...matching.filter(({ watching }) => !watching),
  ]
}

/**
 * The filters live in the page URL, so a reload or a shared link shows the
 * same list. Changing them replaces the history entry instead of adding one
 * per keystroke, and keeps the open film.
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
    watched: toWatchedFilter(params.get("watched")),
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

/** An unknown value in a hand-written URL falls back to the default. */
function toWatchedFilter(value: string | null): WatchedFilter {
  return watchedFilters.find((watched) => watched === value) ?? "no"
}

function setFilters(filters: FilmFilters): void {
  navigate(pageUrl(filters, openFilmId(window.location.search)), {
    replace: true,
  })
}

/** The film whose details are open, named in the page URL; "" when none is. */
export function useOpenFilmId(): string {
  return openFilmId(useSearch())
}

function openFilmId(search: string): string {
  return new URLSearchParams(search).get("film") ?? ""
}

/**
 * The history state of an entry added by opening a film's details, so that
 * closing them goes back to the list's entry instead of adding another.
 */
const openedFilmState = { openedFilm: true }

/**
 * Where a link opens the film's details: the list's address naming the film,
 * as a new history entry, so Back closes the details.
 */
export function filmLink(
  filters: FilmFilters,
  filmId: string
): { href: string; state: unknown } {
  return { href: pageUrl(filters, filmId), state: openedFilmState }
}

/**
 * Closes the open film's details. Goes back when the app added their history
 * entry, and otherwise, after a shared link, drops the film from the address.
 */
export function closeFilm(filters: FilmFilters): void {
  const state: unknown = window.history.state
  if (typeof state === "object" && state !== null && "openedFilm" in state) {
    window.history.back()
  } else {
    dropOpenFilm(filters)
  }
}

/** Takes the film out of the address, in place of the current history entry. */
export function dropOpenFilm(filters: FilmFilters): void {
  navigate(pageUrl(filters, ""), { replace: true })
}

/** The list's address with these filters and, unless "", this film open. */
function pageUrl(filters: FilmFilters, filmId: string): string {
  const params = toSearchParams(filters)
  if (filters.watched !== "no") params.set("watched", filters.watched)
  if (filmId) params.set("film", filmId)
  const query = params.toString()
  return `${window.location.pathname}${query ? `?${query}` : ""}`
}
