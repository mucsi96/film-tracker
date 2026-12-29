import { BookCheckIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { AppLink } from "@/components/nav-link"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useLearnLanguageStatus } from "@/settings/api"
import { useRecommendedWords, type RecommendedWord } from "./api"

const titleId = "words-to-learn-title"

export function WordsToLearnPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1
          id={titleId}
          className="font-heading text-2xl font-semibold text-strong-foreground"
        >
          Words to learn
        </h1>
        <p className="text-muted-foreground">
          The words you don't know yet that occur most often across all your
          films.
        </p>
      </div>
      <Content />
    </div>
  )
}

/** Asks for the words only once a source group is chosen. */
function Content() {
  const learnLanguage = useLearnLanguageStatus()

  if (learnLanguage === "loading") {
    return <Loading />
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
  return <RecommendedWords />
}

function RecommendedWords() {
  const words = useRecommendedWords()

  // A failed refetch keeps the words shown, so only a first load can fail here.
  if (words.data === undefined) {
    return words.isError ? (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Could not load the words</AlertTitle>
        <AlertDescription>
          Learn Language may not be reachable. Reload the page to try again.
        </AlertDescription>
      </Alert>
    ) : (
      <Loading />
    )
  }
  if (words.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={BookCheckIcon} strokeWidth={2} />
          </EmptyMedia>
          <EmptyTitle>No words to recommend</EmptyTitle>
          <EmptyDescription>
            Your captured films have no words you don't know yet.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return <WordsTable words={words.data} />
}

/** A word too long for a phone wraps, so every column stays visible. */
function WordsTable({ words }: { words: RecommendedWord[] }) {
  return (
    <div className="max-w-xl">
      <Table aria-labelledby={titleId}>
        <TableHeader>
          <TableRow>
            <TableHead className="w-0 text-right">Position</TableHead>
            <TableHead>Word</TableHead>
            <TableHead className="w-0 text-right">Occurrences</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {words.map(({ lemma, occurrences }, index) => (
            <TableRow key={lemma}>
              <TableCell className="text-right text-muted-foreground tabular-nums">
                {index + 1}
              </TableCell>
              <TableCell
                lang="de"
                className="font-medium wrap-anywhere hyphens-auto whitespace-normal text-strong-foreground"
              >
                {lemma}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {occurrences.toLocaleString("en-US")}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function Loading() {
  return (
    <div className="flex justify-center p-12">
      <Spinner className="size-8" />
    </div>
  )
}
