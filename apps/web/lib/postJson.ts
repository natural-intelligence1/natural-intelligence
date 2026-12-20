// POST JSON to one of our own API routes and insist on a real answer from it.
//
// fetch() follows redirects. When middleware answered an anonymous POST with a
// 307 to /auth/login, the caller therefore received HTTP 200 with an HTML login
// page: `res.ok` was true, and a handler that checked only `res.ok` reported
// success while the submission went nowhere. That is precisely how anonymous
// enquiries from the public /support page were lost — the page showed its
// confirmation panel and no row was ever written. A failure shaped exactly like
// success is worse than an error, because nobody goes looking for it.
//
// Fixing the allow-list removes that particular redirect. This removes the
// whole class: success here requires the response not to have been redirected,
// to actually be JSON, and to carry the route's own `{ ok: true }`. A redirect
// is named as a redirect rather than folded into a generic fault, so the next
// one is visible in a console the first time it happens.

export type PostJsonFailure =
  | 'redirected'   // followed a redirect — almost always an auth gate
  | 'not-json'     // reached something that answers HTML, not our route
  | 'http-error'   // our route answered, and refused
  | 'network'      // never got an answer

export type PostJsonResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string; reason: PostJsonFailure }

/** Minimal shape of what we need from a Response, so tests need no DOM. */
interface JsonResponse {
  ok: boolean
  status: number
  redirected?: boolean
  url?: string
  headers: { get(name: string): string | null }
  json(): Promise<unknown>
}

type FetchLike = (url: string, init: Record<string, unknown>) => Promise<JsonResponse>

export async function postJson(
  url: string,
  body: unknown,
  fallbackError: string,
  fetchImpl?: FetchLike,
): Promise<PostJsonResult> {
  const doFetch = (fetchImpl ?? (globalThis.fetch as unknown as FetchLike))

  let res: JsonResponse
  try {
    res = await doFetch(url, {
      method: 'POST',
      // Accept tells a well-behaved gate to answer 401 JSON rather than
      // redirect us to a sign-in page we cannot render anyway.
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { ok: false, error: fallbackError, reason: 'network' }
  }

  // A redirect means we did not speak to the route we addressed. Say so.
  if (res.redirected) {
    console.error(`[postJson] ${url} redirected to ${res.url ?? 'elsewhere'} — treating as failure, not success`)
    return { ok: false, error: fallbackError, reason: 'redirected' }
  }

  const contentType = res.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    console.error(`[postJson] ${url} answered ${contentType || 'no content-type'}, not JSON — treating as failure`)
    return { ok: false, error: fallbackError, reason: 'not-json' }
  }

  const parsed = await res.json().catch(() => null)
  const data = (parsed && typeof parsed === 'object') ? parsed as Record<string, unknown> : null

  if (!res.ok) {
    const message = (data && typeof data.error === 'string') ? data.error : fallbackError
    return { ok: false, error: message, reason: 'http-error' }
  }

  if (!data || data.ok !== true) {
    // 200, JSON, but not the acknowledgement the route promises.
    return { ok: false, error: fallbackError, reason: 'not-json' }
  }

  return { ok: true, data }
}
