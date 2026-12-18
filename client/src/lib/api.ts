/**
 * Calls the API and returns its JSON answer, or `undefined` for 204 No
 * Content. Any status other than 2xx is thrown, for TanStack Query to report.
 */
export async function fetchApi<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(path, init)
  if (!response.ok) {
    throw new Error(
      `${init?.method ?? "GET"} ${path} answered ${response.status}`
    )
  }
  return response.status === 204 ? (undefined as T) : response.json()
}
