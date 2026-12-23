import {
  useEffect,
  useEffectEvent,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import {
  Download04Icon,
  Film01Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons"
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
import { AppLink } from "@/components/nav-link"
import { cn } from "@/lib/utils"
import { useLearnLanguageSettings } from "@/settings/api"
import { useFilms, useGenres, type Film } from "./api"
import {
  clearFilters,
  knownSorts,
  sortLabels,
  useFilmFilters,
  type FilmFilters,
  type Sort,
} from "./filters"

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
        onClear={() => setFilters(clearFilters(filters))}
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
  const learnLanguage = useLearnLanguageStatus()

  return (
    <div role="search" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <DebouncedInput
        type="search"
        aria-label="Search"
        placeholder="Search title, cast or description"
        className="sm:max-w-md sm:min-w-64 sm:flex-1"
        value={filters.q}
        onChange={(q) => onChange({ ...filters, q })}
      />
      <NativeSelect
        aria-label="Genre"
        className="w-full sm:w-auto sm:min-w-48"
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
      <DebouncedInput
        type="number"
        aria-label="From year"
        placeholder="From year"
        className="sm:w-32"
        value={filters.from}
        onChange={(from) => onChange({ ...filters, from })}
      />
      <DebouncedInput
        type="number"
        aria-label="To year"
        placeholder="To year"
        className="sm:w-32"
        value={filters.to}
        onChange={(to) => onChange({ ...filters, to })}
      />
      <NativeSelect
        aria-label="Sort"
        className="w-full sm:w-auto sm:min-w-48"
        value={filters.sort}
        onChange={(event) =>
          onChange({ ...filters, sort: event.target.value as Sort })
        }
      >
        {(Object.entries(sortLabels) as [Sort, string][]).map(
          ([sort, label]) => (
            <NativeSelectOption
              key={sort}
              value={sort}
              disabled={
                learnLanguage === "notSetUp" && knownSorts.includes(sort)
              }
            >
              {label}
            </NativeSelectOption>
          )
        )}
      </NativeSelect>
    </div>
  )
}

/** How long typing has to pause before the list follows it. */
const TYPING_DELAY_MS = 300

/**
 * An input that shows what is typed at once, but reports it, and so changes
 * the URL and filters the list, only once typing pauses. A new `value` from
 * outside, such as "Clear filters" or going back, replaces the text.
 */
function DebouncedInput({
  value,
  onChange,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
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
    const timer = setTimeout(() => report(text), TYPING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, value])

  return (
    <Input
      {...props}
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
    return <FilmGrid films={films.data} />
  }

  if (filters.q || filters.genre || filters.from || filters.to) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
          </EmptyMedia>
          <EmptyTitle>No films match</EmptyTitle>
          <EmptyDescription>No film matches these filters.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={onClear}>
            Clear filters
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

/**
 * The films as cards in as many columns as fit: one on a phone, four on a
 * wide screen. Each card is an `article` named by its title.
 */
function FilmGrid({ films }: { films: Film[] }) {
  const learnLanguage = useLearnLanguageStatus()

  return (
    <ul
      aria-label="Films"
      className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-6"
    >
      {films.map((film) => (
        <li key={film.id} className="min-w-0">
          <FilmCard film={film} learnLanguage={learnLanguage} />
        </li>
      ))}
    </ul>
  )
}

function FilmCard({
  film,
  learnLanguage,
}: {
  film: Film
  learnLanguage: LearnLanguageStatus
}) {
  const titleId = `film-${film.id}-title`
  const details = [film.year, formatDuration(film.durationSeconds)]
    .filter(Boolean)
    .join(" · ")

  return (
    <article
      aria-labelledby={titleId}
      className="flex h-full flex-col overflow-hidden rounded-xl border bg-card text-sm text-card-foreground"
    >
      <RtlLink film={film} className="block">
        <Poster url={film.posterUrl} />
      </RtlLink>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-base font-semibold wrap-break-word text-strong-foreground">
            <RtlLink
              film={film}
              className="rounded-sm underline-offset-4 hover:underline"
            >
              <span id={titleId}>{film.title}</span>
            </RtlLink>
          </h2>
          <p className="text-muted-foreground">{details}</p>
          <p className="text-muted-foreground">{film.genres.join(", ")}</p>
        </div>
        <div role="group" aria-label="Known words">
          <KnownWords film={film} learnLanguage={learnLanguage} />
        </div>
        <div role="group" aria-label="Cast">
          <Cast film={film} />
        </div>
        {film.description && (
          <p className="line-clamp-3 text-muted-foreground">
            {film.description}
          </p>
        )}
      </div>
    </article>
  )
}

/**
 * A link to the film's RTL+ detail page, in a new tab. Only its accessible
 * name says that it opens a new tab; the page shows just its content.
 */
function RtlLink({
  film,
  className,
  children,
}: {
  film: Film
  className?: string
  children: ReactNode
}) {
  return (
    <a
      href={film.rtlUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${film.title} (opens RTL+ in a new tab)`}
      className={cn(
        "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className
      )}
    >
      {children}
    </a>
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
 * Whether the list's known word counts can be trusted. A `null` count means
 * "not set up" while no source group is chosen, and "unavailable" otherwise.
 */
type LearnLanguageStatus = "loading" | "notSetUp" | "setUp"

function useLearnLanguageStatus(): LearnLanguageStatus {
  const settings = useLearnLanguageSettings()
  if (settings.isPending) return "loading"
  // Settings that cannot be read leave the counts the list gave.
  if (settings.isError) return "setUp"
  return settings.data.sourceGroupIds.length > 0 ? "setUp" : "notSetUp"
}

/**
 * The share of the film's lemmas Learn Language knows, as a bar with
 * "62% known" and "1,245 of 2,000 words", and the word list download. Says
 * why the share is missing when it is.
 */
function KnownWords({
  film,
  learnLanguage,
}: {
  film: Film
  learnLanguage: LearnLanguageStatus
}) {
  if (film.wordCount === null) {
    return (
      <p className="text-muted-foreground">
        No words. Capture the film again to list its words.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <KnownShare
        wordCount={film.wordCount}
        knownWordCount={film.knownWordCount}
        learnLanguage={learnLanguage}
      />
      <DownloadWords film={film} />
    </div>
  )
}

function KnownShare({
  wordCount,
  knownWordCount,
  learnLanguage,
}: {
  wordCount: number
  knownWordCount: number | null
  learnLanguage: LearnLanguageStatus
}) {
  if (learnLanguage === "loading") {
    return null
  }
  if (learnLanguage === "notSetUp") {
    return (
      <AppLink
        href="/settings/learn-language"
        className="w-fit rounded-sm text-link underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Choose Learn Language source groups in Settings
      </AppLink>
    )
  }
  if (knownWordCount === null) {
    return <div className="text-muted-foreground">Known words unavailable</div>
  }

  const percent = Math.floor((knownWordCount * 100) / wordCount)
  const count = (n: number) => n.toLocaleString("en-US")
  return (
    <>
      <div
        role="meter"
        aria-label="Known words"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <div className="text-muted-foreground">
        <div>{percent}% known</div>
        <div>
          {count(knownWordCount)} of {count(wordCount)} words
        </div>
      </div>
    </>
  )
}

/**
 * Downloads the film's stored lemmas as CSV, with the same sign-in
 * as the poster. The server's `Content-Disposition: attachment` makes it a
 * download named after the film, so the list stays open. There is no
 * `download` attribute: a click with one starts the download outside
 * Playwright's routes, so the UI tests' gateway stand-in could not sign it in.
 */
function DownloadWords({ film }: { film: Film }) {
  return (
    <a
      href={`/api/films/${film.id}/words.csv`}
      className="inline-flex items-center gap-1 rounded-sm text-link underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <HugeiconsIcon icon={Download04Icon} strokeWidth={2} className="size-4" />
      Download words
    </a>
  )
}

/**
 * RTL+ posters are 1200 × 630, shown across the card; the placeholder takes
 * the same space. Cards are at least 18rem wide, so posters stay above 192 px.
 */
const posterBox = "aspect-40/21 w-full"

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
