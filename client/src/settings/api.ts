import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { fetchApi } from "@/lib/api"

/** Which Learn Language words count as known in the film list. */
export type LearnLanguageSettings = {
  sourceGroupIds: string[]
  cardType: string
}

/** What Learn Language offers to choose from, in its own order. */
export type WordSources = {
  sourceGroups: { id: string; name: string }[]
  cardTypes: string[]
}

const settingsPath = "/api/settings/learn-language"
const settingsQueryKey = ["settings", "learn-language"]

export function useLearnLanguageSettings() {
  return useQuery({
    queryKey: settingsQueryKey,
    queryFn: () => fetchApi<LearnLanguageSettings>(settingsPath),
  })
}

/**
 * Whether known words can be asked for. Known words missing while `setUp`
 * mean Learn Language could not be asked.
 */
export type LearnLanguageStatus = "loading" | "notSetUp" | "setUp"

export function useLearnLanguageStatus(): LearnLanguageStatus {
  const settings = useLearnLanguageSettings()
  if (settings.isPending) return "loading"
  // Settings that cannot be read leave it to the API's answers.
  if (settings.isError) return "setUp"
  return settings.data.sourceGroupIds.length > 0 ? "setUp" : "notSetUp"
}

export function useWordSources() {
  return useQuery({
    queryKey: ["learn-language", "word-sources"],
    queryFn: () => fetchApi<WordSources>("/api/learn-language/word-sources"),
  })
}

/**
 * Saves the whole settings. The change shows at once and is rolled back when
 * the save fails.
 */
export function useSaveLearnLanguageSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (settings: LearnLanguageSettings) =>
      fetchApi<void>(settingsPath, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(settings),
      }),
    onMutate: async (settings) => {
      await queryClient.cancelQueries({ queryKey: settingsQueryKey })
      const previous =
        queryClient.getQueryData<LearnLanguageSettings>(settingsQueryKey)
      queryClient.setQueryData(settingsQueryKey, settings)
      return { previous }
    },
    onError: (_error, _settings, context) =>
      queryClient.setQueryData(settingsQueryKey, context?.previous),
    // Not awaited: the change already shows, so a failed save is reported
    // without waiting for the settings to load again.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: settingsQueryKey })
    },
  })
}
