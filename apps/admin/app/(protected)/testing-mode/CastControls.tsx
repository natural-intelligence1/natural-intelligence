'use client'

import { useState, useTransition } from 'react'
import { loadTestCast, clearTestCast, type ActionResult } from '@/app/actions/cockpit'

// ─── Load / Clear the test cast ──────────────────────────────────────────────
//
// Loading is gated on three things, and each one is named on screen rather
// than expressed as a greyed-out button with no explanation:
//
//   1. not Production
//   2. the four controlled aliases confirmed as configured and reachable
//   3. testing mode already on
//
// (2) is the Founder's own condition. Creating accounts on addresses that may
// not receive mail would produce four identities nobody can sign in as, and
// tidying those away is not something this interface should be doing.
//
// Clearing stays available whenever a cast exists, because it only ENDS roles
// and never deletes anything.

export function CastControls({
  castPresent, castTotal, testingModeOn, isProduction, aliasesConfirmed,
}: {
  castPresent: number
  castTotal: number
  testingModeOn: boolean
  isProduction: boolean
  aliasesConfirmed: boolean
}) {
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, startTransition] = useTransition()

  const blockers: string[] = []
  if (isProduction) blockers.push('this is Production')
  if (!aliasesConfirmed) {
    blockers.push('the four controlled aliases are not yet confirmed as configured and reachable')
  }
  if (!testingModeOn) blockers.push('testing mode is off')

  const canLoad = blockers.length === 0 && castPresent < castTotal

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={pending || !canLoad}
          onClick={() => startTransition(async () => setResult(await loadTestCast()))}
          className="text-[13px] font-medium px-4 py-2 rounded"
          style={{
            background: canLoad ? '#2E4636' : '#F1ECE2',
            color: canLoad ? '#F4ECDD' : '#8A8A8A',
            border: canLoad ? 'none' : '1px dashed #DED5C6',
            minHeight: 40,
            cursor: canLoad ? 'pointer' : 'not-allowed',
          }}
        >
          {pending ? 'Working…' : 'Load test cast'}
        </button>

        <button
          type="button"
          disabled={pending || castPresent === 0}
          onClick={() => startTransition(async () => setResult(await clearTestCast()))}
          className="text-[13px] font-medium px-4 py-2 rounded border"
          style={{
            borderColor: '#DED5C6', background: '#FFFDF9',
            color: castPresent === 0 ? '#8A8A8A' : '#2E4636',
            minHeight: 40,
          }}
        >
          Clear test cast
        </button>

        <span className="text-[12px]" style={{ color: '#6A7A6E' }}>
          {castPresent} of {castTotal} present
        </span>
      </div>

      {/* The reason is always stated. A disabled control with no explanation
          is indistinguishable from a broken one. */}
      {blockers.length > 0 && (
        <div
          role="note"
          className="rounded-lg px-4 py-3 text-[12.5px] leading-relaxed"
          style={{ background: '#F1ECE2', border: '1px solid #DED5C6', color: '#4A544C' }}
        >
          <strong>Loading is withheld because </strong>
          {blockers.length === 1
            ? blockers[0] + '.'
            : blockers.slice(0, -1).join(', ') + ' and ' + blockers[blockers.length - 1] + '.'}
          {!aliasesConfirmed && (
            <span className="block mt-1.5">
              Once the aliases are live, set <code>NI_TEST_CAST_ALIASES_CONFIRMED=true</code> in
              the Admin environment for the non-production deployment. The cast is never loaded
              in Production from this interface.
            </span>
          )}
        </div>
      )}

      {result && (
        <div
          role="status"
          className="rounded-lg px-4 py-3 text-[12.5px] leading-relaxed"
          style={
            result.ok
              ? { background: '#E8F1E6', border: '1px solid #BFD6BB', color: '#2E4636' }
              : { background: '#FDF6E6', border: '1px solid #D9A93E', color: '#6B4E12' }
          }
        >
          {result.message}
        </div>
      )}
    </div>
  )
}
