import { describe, it, expect, vi } from 'vitest'
import { postJson } from './postJson'

// A Response stand-in. Only the fields postJson actually reads.
function response(init: {
  ok?: boolean
  status?: number
  redirected?: boolean
  url?: string
  contentType?: string | null
  body?: unknown
  bodyThrows?: boolean
}) {
  return {
    ok:         init.ok ?? true,
    status:     init.status ?? 200,
    redirected: init.redirected ?? false,
    url:        init.url,
    headers:    { get: (n: string) => (n.toLowerCase() === 'content-type' ? (init.contentType ?? 'application/json') : null) },
    json:       async () => { if (init.bodyThrows) throw new Error('not json'); return init.body ?? { ok: true } },
  }
}

const fetchReturning = (r: ReturnType<typeof response>) => vi.fn(async () => r)

describe('postJson', () => {
  it('accepts the acknowledgement our routes actually send', async () => {
    const result = await postJson('/api/support', { a: 1 }, 'fallback', fetchReturning(response({ body: { ok: true } })))
    expect(result.ok).toBe(true)
  })

  // The defect this helper exists for. In Production, middleware answered an
  // anonymous POST with 307 -> /auth/login; fetch followed it, so the caller
  // saw a 200 with an HTML page and `res.ok === true`. Checking res.ok alone
  // reported success and the enquiry was discarded. This must now fail.
  it('refuses a followed redirect to the sign-in page, even though it is a 200', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const loginPage = response({
      ok: true,              // it really is a 200
      status: 200,
      redirected: true,
      url: 'https://natural-intelligence.uk/auth/login?redirectTo=%2Fapi%2Fsupport',
      contentType: 'text/html; charset=utf-8',
      body: { ok: true },    // even if the body somehow parsed, it must still fail
    })

    const result = await postJson('/api/support', { a: 1 }, 'Something went wrong', fetchReturning(loginPage))

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe('redirected')
    // and it says so out loud, so the next one is visible the first time
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('refuses an HTML 200 even when it was not flagged as redirected', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await postJson('/api/support', {}, 'fallback',
      fetchReturning(response({ contentType: 'text/html', body: { ok: true } })))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe('not-json')
    consoleError.mockRestore()
  })

  it('surfaces the route’s own error message when it refuses', async () => {
    const result = await postJson('/api/support', {}, 'fallback',
      fetchReturning(response({ ok: false, status: 400, body: { error: 'Invalid email address' } })))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBe('Invalid email address')
      expect(result.reason).toBe('http-error')
    }
  })

  it('falls back when a refusal carries no message', async () => {
    const result = await postJson('/api/support', {}, 'Something went wrong',
      fetchReturning(response({ ok: false, status: 500, body: {} })))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toBe('Something went wrong')
  })

  it('refuses a JSON 200 that is not the acknowledgement', async () => {
    const result = await postJson('/api/support', {}, 'fallback',
      fetchReturning(response({ body: { queued: 'maybe' } })))
    expect(result.ok).toBe(false)
  })

  it('refuses unparseable JSON rather than assuming it worked', async () => {
    const result = await postJson('/api/support', {}, 'fallback',
      fetchReturning(response({ bodyThrows: true })))
    expect(result.ok).toBe(false)
  })

  it('reports a network failure as a network failure', async () => {
    const result = await postJson('/api/support', {}, 'fallback',
      vi.fn(async () => { throw new Error('offline') }) as never)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe('network')
  })

  it('asks for JSON, so a well-behaved gate answers 401 instead of redirecting', async () => {
    const spy = fetchReturning(response({}))
    await postJson('/api/support', { a: 1 }, 'fallback', spy)
    const init = spy.mock.calls[0][1] as { headers: Record<string, string>; method: string; body: string }
    expect(init.method).toBe('POST')
    expect(init.headers.Accept).toBe('application/json')
    expect(init.body).toBe('{"a":1}')
  })
})
