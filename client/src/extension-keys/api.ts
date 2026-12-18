import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { fetchApi } from "@/lib/api"

/** A key as listed: never its value. Times are ISO 8601. */
export type ExtensionKey = {
  id: string
  name: string
  createdAt: string
  lastUsedAt: string | null
}

/** The only answer that carries the key value. */
export type CreatedExtensionKey = ExtensionKey & { key: string }

const keysQueryKey = ["extension-keys"]

/** Newest first. */
export function useExtensionKeys() {
  return useQuery({
    queryKey: keysQueryKey,
    queryFn: () => fetchApi<ExtensionKey[]>("/api/extension-keys"),
  })
}

export function useCreateExtensionKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) =>
      fetchApi<CreatedExtensionKey>("/api/extension-keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keysQueryKey }),
  })
}

export function useRevokeExtensionKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      fetchApi<void>(`/api/extension-keys/${id}`, { method: "DELETE" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keysQueryKey }),
  })
}
