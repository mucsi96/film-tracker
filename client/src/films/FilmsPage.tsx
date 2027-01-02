import {
  useEffect,
  useEffectEvent,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import {
  Download04Icon,
  Film01Icon,
  LinkSquare02Icon,
  Search01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { AppLink } from "@/components/nav-link"
import { cn } from "@/lib/utils"
import {
  useLearnLanguageStatus,
  type LearnLanguageStatus,
} from "@/settings/api"
import {
  filmStatus,
  statusLabels,
  useFilms,
  useGenres,
  useSetStatus,
  type Film,
  type FilmStatus,
} from "./api"
import {
  clearFilters,
  closeFilm,
  dropOpenFilm,
  filmLink,
  filterByWatched,
  knownSorts,
  sortLabels,
  useFilmFilters,
  useOpenFilmId,
  watchedLabels,
  type FilmFilters,
  type Sort,
  type WatchedFilter,
} from "./filters"

export function FilmsPage() {
  const [filters, setFilters] = useFilmFilters()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold text-strong-foreground">
          Films
        </h1>
        <AppLink
          href="/words-to-learn"
          className={buttonVariants({ variant: "outline" })}
        >
          Words to learn
        </AppLink>
      </div>
      <Toolbar filters={filters} onChange={setFilters} />
      <FilmList filters={filters} onChange={setFilters} />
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
      <NativeSelect
        aria-label="Watched"
        className="w-full sm:w-auto sm:min-w-36"
        value={filters.watched}
        onChange={(event) =>
          onChange({
            ...filters,
            watched: event.target.value as WatchedFilter,
          })
        }
      >
        {Object.entries(watchedLabels).map(([watched, label]) => (
          <NativeSelectOption key={watched} value={watched}>
            {label}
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
  onChange,
}: {
  filters: FilmFilters
  onChange: (filters: FilmFilters) => void
}) {
  const films = useFilms(filters)
  const openFilmId = useOpenFilmId()
  const learnLanguage = useLearnLanguageStatus()
  const openFilm = films.data?.find(({ id }) => id === openFilmId)

  // An address naming a film the API does not list shows just the list. A film
  // that only the watched filter hides stays open.
  const notListed =
    openFilmId !== "" &&
    films.isSuccess &&
    !films.isPlaceholderData &&
    openFilm === undefined
  useEffect(() => {
    if (notListed) dropOpenFilm(filters)
  }, [notListed, filters])

  return (
    <>
      <FilmListContent
        films={films}
        filters={filters}
        learnLanguage={learnLanguage}
        onChange={onChange}
      />
      <FilmDetails
        film={openFilm}
        learnLanguage={learnLanguage}
        onClose={() => closeFilm(filters)}
      />
    </>
  )
}

function FilmListContent({
  films,
  filters,
  learnLanguage,
  onChange,
}: {
  films: ReturnType<typeof useFilms>
  filters: FilmFilters
  learnLanguage: LearnLanguageStatus
  onChange: (filters: FilmFilters) => void
}) {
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

  const listedFilms = filterByWatched(films.data, filters.watched)

  if (listedFilms.length > 0) {
    return (
      <FilmGrid
        films={listedFilms}
        filters={filters}
        learnLanguage={learnLanguage}
      />
    )
  }

  const hiddenByWatched = films.data.length > 0

  if (hiddenByWatched && filters.watched === "no") {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} />
          </EmptyMedia>
          <EmptyTitle>Only watched films match</EmptyTitle>
          <EmptyDescription>
            Films you have watched are hidden.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            variant="outline"
            onClick={() => onChange({ ...filters, watched: "yes" })}
          >
            Show watched films
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  if (
    hiddenByWatched ||
    filters.q ||
    filters.genre ||
    filters.from ||
    filters.to
  ) {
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
          <Button
            variant="outline"
            onClick={() => onChange(clearFilters(filters))}
          >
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
function FilmGrid({
  films,
  filters,
  learnLanguage,
}: {
  films: Film[]
  filters: FilmFilters
  learnLanguage: LearnLanguageStatus
}) {
  return (
    <ul
      aria-label="Films"
      className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-6"
    >
      {films.map((film) => (
        <li key={film.id} className="min-w-0">
          <FilmCard
            film={film}
            filters={filters}
            learnLanguage={learnLanguage}
          />
        </li>
      ))}
    </ul>
  )
}

/**
 * The title links to the film's details. Its link stretches over the whole
 * card, so the poster opens them too; the links inside the card sit above it.
 */
function FilmCard({
  film,
  filters,
  learnLanguage,
}: {
  film: Film
  filters: FilmFilters
  learnLanguage: LearnLanguageStatus
}) {
  const titleId = `film-${film.id}-title`
  const status = filmStatus(film)

  return (
    <article
      aria-labelledby={titleId}
      className="relative flex h-full flex-col overflow-hidden rounded-xl border bg-card text-sm text-card-foreground"
    >
      <Poster url={film.posterUrl} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-base font-semibold wrap-break-word text-strong-foreground">
            <AppLink
              {...filmLink(filters, film.id)}
              id={titleId}
              className="underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
            >
              {film.title}
            </AppLink>
          </h2>
          <FilmFacts film={film} />
          {status === "watching" && (
            <p className="flex h-8 w-fit items-center rounded-lg bg-warn-soft px-3 font-medium text-warn-soft-foreground">
              {statusLabels.watching}
            </p>
          )}
          {status === "watched" && (
            <p className="flex items-center gap-1 text-foreground">
              <HugeiconsIcon
                icon={Tick02Icon}
                strokeWidth={2}
                className="size-4"
              />
              {statusLabels.watched}
            </p>
          )}
        </div>
        <div role="group" aria-label="Known words">
          <KnownWords film={film} learnLanguage={learnLanguage} />
        </div>
      </div>
    </article>
  )
}

/** "2021 · 2 h 35 min" and the genres. */
function FilmFacts({ film }: { film: Film }) {
  const details = [film.year, formatDuration(film.durationSeconds)]
    .filter(Boolean)
    .join(" · ")

  return (
    <>
      <p className="text-muted-foreground">{details}</p>
      <p className="text-muted-foreground">{film.genres.join(", ")}</p>
    </>
  )
}

/**
 * The open film's details: full screen on a phone, a side panel beside the
 * list from 768 px up. While they close, they keep showing the film they had.
 */
function FilmDetails({
  film,
  learnLanguage,
  onClose,
}: {
  film: Film | undefined
  learnLanguage: LearnLanguageStatus
  onClose: () => void
}) {
  const [shown, setShown] = useState(film)
  if (film !== undefined && film !== shown) {
    setShown(film)
  }

  return (
    <Sheet
      open={film !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent className="data-[side=right]:w-full data-[side=right]:border-l-0 data-[side=right]:sm:max-w-none data-[side=right]:md:w-[30rem] data-[side=right]:md:border-l">
        {shown && (
          <FilmDetailsContent film={shown} learnLanguage={learnLanguage} />
        )}
      </SheetContent>
    </Sheet>
  )
}

function FilmDetailsContent({
  film,
  learnLanguage,
}: {
  film: Film
  learnLanguage: LearnLanguageStatus
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <SheetHeader className="pr-14">
        <SheetTitle className="text-lg font-semibold wrap-break-word text-strong-foreground">
          {film.title}
        </SheetTitle>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-6 pb-6">
        <div className="overflow-hidden rounded-lg">
          <Poster url={film.posterUrl} />
        </div>
        <div className="flex flex-col gap-1">
          <FilmFacts film={film} />
        </div>
        <Status key={film.id} film={film} />
        <a
          href={film.rtlUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open on RTL+ (opens in a new tab)"
          className={cn(buttonVariants({ variant: "outline" }), "w-fit")}
        >
          Open on RTL+
          <HugeiconsIcon
            icon={LinkSquare02Icon}
            strokeWidth={2}
            data-icon="inline-end"
          />
        </a>
        <DetailsSection title="Known words">
          <KnownWords film={film} learnLanguage={learnLanguage}>
            {learnLanguage === "setUp" && film.knownWordCount !== null && (
              <DownloadUnknownWords film={film} />
            )}
          </KnownWords>
        </DetailsSection>
        <DetailsSection title="Cast">
          <Cast film={film} />
        </DetailsSection>
        {film.description && (
          <p className="text-foreground">{film.description}</p>
        )}
      </div>
    </div>
  )
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })

/**
 * Shows and sets the film's status, with the date of a watched film. While a
 * change is saved, the select shows it and stays enabled, because a disabled
 * one would lose the keyboard focus.
 */
function Status({ film }: { film: Film }) {
  const selectId = useId()
  const setStatus = useSetStatus()
  const status = setStatus.isPending ? setStatus.variables.to : filmStatus(film)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor={selectId}>Status</Label>
        <NativeSelect
          id={selectId}
          className="min-w-36"
          value={status}
          onChange={(event) =>
            setStatus.mutate({
              filmId: film.id,
              from: status,
              to: event.target.value as FilmStatus,
            })
          }
        >
          {Object.entries(statusLabels).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p role="status" className="text-muted-foreground">
          {film.watchedAt !== null && (
            <>
              Watched on{" "}
              <time dateTime={film.watchedAt}>
                {dateFormat.format(new Date(film.watchedAt))}
              </time>
            </>
          )}
        </p>
      </div>
      {setStatus.isError && (
        <Alert variant="destructive">
          <AlertTitle>Your change was not saved. Try again.</AlertTitle>
        </Alert>
      )}
    </div>
  )
}

/** A titled part of the details; the title names its group. */
function DetailsSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const titleId = useId()

  return (
    <div className="flex flex-col gap-1.5">
      <h3
        id={titleId}
        className="font-heading text-sm font-semibold text-strong-foreground"
      >
        {title}
      </h3>
      <div role="group" aria-labelledby={titleId}>
        {children}
      </div>
    </div>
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
 * The share of the film's lemmas Learn Language knows, as a bar with
 * "62% known" and "1,245 of 2,000 words", followed by `children` (the
 * unknown words download in the details). Says why the share is missing when it is.
 */
function KnownWords({
  film,
  learnLanguage,
  children,
}: {
  film: Film
  learnLanguage: LearnLanguageStatus
  children?: ReactNode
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
      {children}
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
        className="relative z-10 w-fit rounded-sm text-link underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
 * Downloads the film's stored lemmas Learn Language does not know as CSV, with
 * the same sign-in as the poster. The server's `Content-Disposition:
 * attachment` makes it a download named after the film, so the details stay
 * open. There is no `download` attribute: a click with one starts the download
 * outside Playwright's routes, so the UI tests' gateway stand-in could not sign
 * it in.
 */
function DownloadUnknownWords({ film }: { film: Film }) {
  return (
    <a
      href={`/api/films/${film.id}/unknown-words.csv`}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-link underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <HugeiconsIcon icon={Download04Icon} strokeWidth={2} className="size-4" />
      Download unknown words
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
