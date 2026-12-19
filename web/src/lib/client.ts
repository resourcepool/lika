/**
 * Browser-side calls to the Lika API, through the /bff route of this server.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errorCode?: string,
  ) {
    super(message)
  }
}

/** Error codes of the /bff route meaning the browser is no longer signed in */
const SESSION_OVER = ["session-ended", "not-signed-in"]

/** A list repeats the parameter: `meta=a&meta=b` */
type Query = Record<string, string | number | boolean | undefined | null | string[]>

export function withQuery(path: string, query?: Query): string {
  if (!query) {
    return path
  }
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      value.forEach((item) => params.append(key, item))
    } else if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value))
    }
  }
  const search = params.toString()
  return search ? `${path}?${search}` : path
}

export async function api<T = void>(
  path: string,
  init: { method?: string; body?: unknown; query?: Query; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(withQuery(`/bff${path}`, init.query), {
    method: init.method ?? "GET",
    signal: init.signal,
    headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  const data = text ? safeJson(text) : undefined
  if (!response.ok) {
    const error = data as { message?: string; errorCode?: string } | undefined
    if (response.status === 401 && SESSION_OVER.includes(error?.errorCode ?? "") && typeof window !== "undefined") {
      // Signed out elsewhere, disabled, or the session expired: reload everything from the sign-in page
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/signin?expired=1")
    }
    throw new ApiError(response.status, error?.message ?? `Request failed (${response.status})`, error?.errorCode)
  }
  return data as T
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
