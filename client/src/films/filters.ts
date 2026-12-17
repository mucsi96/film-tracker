import { useSyncExternalStore } from "react"
import { toSearchParams } from "./api"

/** The search text and genre of the film list. Empty means not set. */
export type FilmFilters = { q: string; genre: string }

/**
 * The filters live in the page URL, so a reload or a shared link shows the
 * same list. Changing them replaces the history entry instead of adding one
 * per keystroke.
 */
export function useFilmFilters(): [FilmFilters, (filters: FilmFilters) => void] {
  const search = useSyncExternalStore(subscribe, () => window.location.search)
  const params = new URLSearchParams(search)
  const filters = { q: params.get("q") ?? "", genre: params.get("genre") ?? "" }
  return [filters, setFilters]
}

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener("popstate", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("popstate", listener)
  }
}

function setFilters(filters: FilmFilters): void {
  const query = toSearchParams(filters).toString()
  const url = `${window.location.pathname}${query ? `?${query}` : ""}`
  window.history.replaceState(window.history.state, "", url)
  listeners.forEach((listener) => listener())
}
