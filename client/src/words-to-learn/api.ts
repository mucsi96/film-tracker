import { useQuery } from "@tanstack/react-query"
import { fetchApi } from "@/lib/api"

/** A word the owner does not know, with its occurrences across all films. */
export type RecommendedWord = {
  lemma: string
  occurrences: number
}

/** At most 50 words, in the order to learn them. Fails without a source group. */
export function useRecommendedWords() {
  return useQuery({
    queryKey: ["recommended-words"],
    queryFn: () => fetchApi<RecommendedWord[]>("/api/recommended-words"),
  })
}
