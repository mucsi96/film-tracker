import { navigate, useSearch } from "@/lib/location"
import { toSearchParams } from "./api"

/** The search text and genre of the film list. Empty means not set. */
export type FilmFilters = { q: string; genre: string }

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
  const filters = { q: params.get("q") ?? "", genre: params.get("genre") ?? "" }
  return [filters, setFilters]
}

function setFilters(filters: FilmFilters): void {
  const query = toSearchParams(filters).toString()
  navigate(`${window.location.pathname}${query ? `?${query}` : ""}`, {
    replace: true,
  })
}
