import { useEffect, useEffectEvent, useState } from "react"
import { Film01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { useFilms, useGenres, type Film } from "./api"
import { sorts, useFilmFilters, type FilmFilters, type Sort } from "./filters"

export function FilmsPage() {
  const [filters, setFilters] = useFilmFilters()

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-semibold text-strong-foreground">
        Films
      </h1>
      <Toolbar filters={filters} onChange={setFilters} />
      <FilmList
        filters={filters}
        onClear={() => setFilters({ ...filters, q: "", genre: "" })}
      />
    </div>
  )
}

function Toolbar({
  filters,
  onChange,
}: {
  filters: FilmFilters
  onChange: (filters: FilmFilters) => void
}) {
  const genres = useGenres()

  return (
    <div role="search" className="flex flex-wrap gap-3">
      <SearchBox
        value={filters.q}
        onChange={(q) => onChange({ ...filters, q })}
      />
      <NativeSelect
        aria-label="Genre"
        className="min-w-48"
        value={filters.genre}
        onChange={(event) =>
          onChange({ ...filters, genre: event.target.value })
        }
      >
        <NativeSelectOption value="">All genres</NativeSelectOption>
        {genres.data?.map((genre) => (
          <NativeSelectOption key={genre} value={genre}>
            {genre}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect
        aria-label="Sort"
        className="min-w-48"
        value={filters.sort}
        onChange={(event) =>
          onChange({ ...filters, sort: event.target.value as Sort })
        }
      >
        {sorts.map((sort) => (
          <NativeSelectOption key={sort} value={sort}>
            {sortLabels[sort]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )
}

const sortLabels: Record<Sort, string> = {
  captured: "Recently captured",
  easiest: "Easiest first",
  hardest: "Hardest first",
  newest: "Newest first",
  oldest: "Oldest first",
}

/** How long typing has to pause before the search runs. */
const SEARCH_DELAY_MS = 300

/**
 * Shows what is typed at once, but reports it, and so changes the URL and
 * searches, only once typing pauses. A new `value` from outside, such as
 * "Clear search" or going back, replaces the text.
 */
function SearchBox({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [text, setText] = useState(value)
  const [reported, setReported] = useState(value)
  if (value !== reported) {
    setReported(value)
    setText(value)
  }

  const report = useEffectEvent(onChange)
  useEffect(() => {
    if (text === value) return
    const timer = setTimeout(() => report(text), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, value])

  return (
    <Input
      type="search"
      aria-label="Search"
      placeholder="Search title, cast or description"
      className="max-w-md flex-1"
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  )
}

function FilmList({
  filters,
  onClear,
}: {
  filters: FilmFilters
  onClear: () => void
}) {
  const films = useFilms(filters)

  if (films.isPending) {
    return (
      <div className="flex justify-center p-12">
        <Spinner className="size-8" />
      </div>
    )
  }

  if (films.isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load the films</AlertTitle>
        <AlertDescription>Reload the page to try again.</AlertDescription>
      </Alert>
    )
  }

  if (films.data.length > 0) {
    return <FilmTable films={films.data} />
  }

  if (filters.q || filters.genre) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
          </EmptyMedia>
          <EmptyTitle>No films match</EmptyTitle>
          <EmptyDescription>
            No film matches this search and genre.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={onClear}>
            Clear search
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HugeiconsIcon icon={Film01Icon} strokeWidth={2} />
        </EmptyMedia>
        <EmptyTitle>No films yet</EmptyTitle>
        <EmptyDescription>
          Films are added with the Film Tracker browser extension, while they
          play on RTL+.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

function FilmTable({ films }: { films: Film[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>
            <span className="sr-only">Poster</span>
          </TableHead>
          <TableHead>Title</TableHead>
          <TableHead>Year</TableHead>
          <TableHead>Genres</TableHead>
          <TableHead>Duration</TableHead>
          <TableHead>Language level</TableHead>
          <TableHead>Cast</TableHead>
          <TableHead>Description</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {films.map((film) => (
          <TableRow key={film.id}>
            <TableCell>
              <Poster url={film.posterUrl} />
            </TableCell>
            <TableCell className="font-medium whitespace-normal text-strong-foreground">
              {film.title}
            </TableCell>
            <TableCell>{film.year}</TableCell>
            <TableCell className="whitespace-normal">
              {film.genres.join(", ")}
            </TableCell>
            <TableCell>{formatDuration(film.durationSeconds)}</TableCell>
            <TableCell className="min-w-40 whitespace-normal">
              <LanguageLevel film={film} />
            </TableCell>
            <TableCell className="min-w-40 whitespace-normal">
              <Cast film={film} />
            </TableCell>
            <TableCell className="max-w-md min-w-64 whitespace-normal text-muted-foreground">
              <p className="line-clamp-3">{film.description}</p>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** Why a film's latest cast lookup found no cast, by its outcome. */
const castLookupNotes: Record<Film["castLookup"], string | null> = {
  found: null,
  notFound: "No cast found on TMDB.",
  failed: "Cast lookup failed. Capture the film again to retry.",
  pending: "Cast lookup did not finish. Capture the film again to retry.",
}

/**
 * The actors in billing order, and why the cast is missing when the lookup
 * did not find it. A failed lookup keeps the cast of an earlier capture.
 */
function Cast({ film }: { film: Film }) {
  const note = castLookupNotes[film.castLookup]

  return (
    <>
      {film.cast.length > 0 && <p>{film.cast.join(", ")}</p>}
      {note && <p className="text-muted-foreground">{note}</p>}
    </>
  )
}

/**
 * "B1 · 95% at 3,179 words · 98% at 11,202 words", or why a film has no
 * level. The level is the server's; this only formats it.
 */
function LanguageLevel({ film }: { film: Film }) {
  if (
    film.cefrLevel === null ||
    film.vocabulary95 === null ||
    film.vocabulary98 === null
  ) {
    return (
      <p className="text-muted-foreground">
        Not scored. Capture the film again to score it.
      </p>
    )
  }
  const words = (count: number) => `${count.toLocaleString("en-US")} words`
  return (
    <p>
      {film.cefrLevel} · 95% at {words(film.vocabulary95)} · 98% at{" "}
      {words(film.vocabulary98)}
    </p>
  )
}

/**
 * RTL+ posters are 1200 × 630; the placeholder takes the same space.
 * `max-w-none` lifts the base `max-width: 100%` on images, which lets a table
 * squeeze the poster column when other columns hold long text.
 */
const posterBox = "aspect-40/21 w-48 max-w-none rounded-md"

/** The poster, or the placeholder when there is none or it fails to load. */
function Poster({ url }: { url: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  if (url === null || url === failedUrl) {
    return <PosterPlaceholder />
  }
  return (
    <img
      src={url}
      alt="Poster"
      loading="lazy"
      className={cn(posterBox, "bg-muted object-cover")}
      onError={() => setFailedUrl(url)}
    />
  )
}

function PosterPlaceholder() {
  return (
    <div
      className={cn(
        posterBox,
        "flex items-center justify-center bg-muted text-muted-foreground"
      )}
    >
      <HugeiconsIcon
        icon={Film01Icon}
        strokeWidth={2}
        role="img"
        aria-label="No poster"
        aria-hidden={false}
      />
    </div>
  )
}

/** "2 h 35 min", or "" when RTL+ gave no duration. */
function formatDuration(seconds: number | null): string {
  if (seconds === null) {
    return ""
  }
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`
}
