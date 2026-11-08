/** Shape of an Axios-style HTTP error as far as the UI needs it. */
export interface ApiErrorResponse {
  status?: number
  data?: { message?: unknown } | string | null
}

export function apiErrorResponse(error: unknown): ApiErrorResponse | undefined {
  return (error as { response?: ApiErrorResponse } | null | undefined)?.response
}

/**
 * Server message of a failed request, or `fallback` when there is none.
 * `acceptText` also accepts a plain-text response body as the message.
 */
export function apiErrorMessage(error: unknown, fallback: string, acceptText = false): string {
  const data = apiErrorResponse(error)?.data
  if (typeof data === 'string') return acceptText && data ? data : fallback
  const message = data?.message
  return typeof message === 'string' && message ? message : fallback
}
