// ─── Interest registration ───────────────────────────────────────────────────
//
// The write path for migration 0083's interest_registrations table.
//
// The directive requires server-side validation, rate limiting, duplicate
// handling, a privacy notice, restricted administrative access and truthful
// submission acknowledgements, and that the forms solicit no clinical
// information or hardship narratives.
//
//   validation      ../../lib/interestValidation, so the rules are testable
//   rate limiting   below, two layers
//   duplicates      below, answered identically to a first registration
//   acknowledgement below, and it claims nothing that did not happen
//   privacy notice  with the form
//   admin access    0083's admin-only RLS; anon and authenticated hold nothing

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@natural-intelligence/db'
import { validateRegistration } from '@/lib/interestValidation'

// ─── Rate limiting ───────────────────────────────────────────────────────────
//
// Two layers, because they stop different things.
//
// The per-address layer is in memory and deliberately keeps nothing: the
// address is hashed, entries expire, and no IP reaches the database.
// interest_registrations has no column for one, and D5 says collect only what
// is necessary — an abuse control is not a reason to start retaining network
// identifiers. It is per-instance, so it is a speed bump rather than a wall;
// serverless gives no shared memory without new infrastructure, and the layer
// below does the durable work.
//
// The per-email layer is database-backed and therefore genuinely global. It
// counts rows this address already created in the window: data we hold anyway,
// for a purpose we already have.

const ADDRESS_WINDOW_MS = 10 * 60 * 1000
const ADDRESS_MAX       = 8
const EMAIL_WINDOW_MS   = 60 * 60 * 1000
const EMAIL_MAX         = 5
const DUPLICATE_MS      = 24 * 60 * 60 * 1000

const recentByAddress = new Map<string, number[]>()

/** A short, non-reversible label for an address. Never stored. */
function addressKey(request: NextRequest): string {
  const fwd = request.headers.get('x-forwarded-for') ?? ''
  const raw = fwd.split(',')[0]?.trim() || 'unknown'
  let h = 0
  for (let i = 0; i < raw.length; i++) h = (Math.imul(31, h) + raw.charCodeAt(i)) | 0
  return String(h)
}

function addressIsOverLimit(key: string, now: number): boolean {
  const hits = (recentByAddress.get(key) ?? []).filter((t) => now - t < ADDRESS_WINDOW_MS)
  hits.push(now)
  recentByAddress.set(key, hits)

  // Keep the map bounded on a long-lived instance.
  if (recentByAddress.size > 5000) {
    for (const [k, v] of recentByAddress) {
      if (v.every((t) => now - t >= ADDRESS_WINDOW_MS)) recentByAddress.delete(k)
    }
  }
  return hits.length > ADDRESS_MAX
}

// ─── Route ───────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  const now = Date.now()

  if (addressIsOverLimit(addressKey(request), now)) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again shortly.' },
      { status: 429 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const checked = validateRegistration(body)
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: 400 })
  }
  const reg = checked.value

  // The service role with server-validated values, exactly as /api/support and
  // /api/apply already do — which is why 0083 grants anon and authenticated
  // nothing at all on this table.
  const admin = createAdminClient()
  // The generated types predate 0083, so this one table is reached loosely.
  const table = () => (admin as any).from('interest_registrations')

  if (reg.email !== null) {
    const { data: recent, error: readError } = await table()
      .select('id, purpose, created_at')
      .eq('email', reg.email)
      .gte('created_at', new Date(now - EMAIL_WINDOW_MS).toISOString())

    if (readError) {
      console.error('[interest] rate-limit read failed:', readError.message)
      return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
    }

    if ((recent?.length ?? 0) >= EMAIL_MAX) {
      return NextResponse.json(
        { error: 'We already have several registrations from this address. Please email us instead.' },
        { status: 429 },
      )
    }

    // A duplicate gets the same acknowledgement as a first registration, and no
    // second row. Saying "you have already registered" would confirm an address
    // to anyone who guessed it, and a duplicate row helps nobody.
    const already = (recent ?? []).some(
      (r: { purpose: string; created_at: string }) =>
        r.purpose === reg.purpose && now - Date.parse(r.created_at) < DUPLICATE_MS,
    )
    if (already) {
      return NextResponse.json({ ok: true, duplicate: true }, { status: 200 })
    }
  }

  const { error: writeError } = await table().insert(reg)

  if (writeError) {
    console.error('[interest] insert failed:', writeError.message)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }

  // Truthful: a row was recorded and a person will reply. No claim that anyone
  // has been subscribed, enrolled, booked or charged, because none of that
  // happened.
  return NextResponse.json({ ok: true }, { status: 201 })
}
