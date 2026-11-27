'use client'

import { useState, useTransition } from 'react'
import type { AuthorityState } from '@natural-intelligence/db'
import { assignCaseRole, endCaseRole, type ActionResult } from '@/app/actions/cockpit'
import { AuthorityBadge, Pill } from '@/app/components/cockpit/Primitives'

// ─── One team slot ───────────────────────────────────────────────────────────
//
// Assign, replace, end. All three go to the database and report what it said.
//
// REPLACE IS NOT A SPECIAL OPERATION. It is "end the current holder, with a
// reason" followed by "assign the new one" — two visible steps, two audit
// rows, and the outgoing assignment preserved in the history. A single atomic
// "replace" would hide which of the two halves failed, and would invite the
// idea that the old row could simply be overwritten.

interface Occupant {
  roleId: string
  practitionerId: string
  name: string
  supervisorName: string | null
  hasSupervisor: boolean
  startedAt: string | null
  authority: AuthorityState
}

interface Candidate { id: string; label: string; isTest: boolean }

export function SlotPanel({
  caseId, slotLabel, teamRole, clinical, occupants, candidates,
  needsSupervisor, caseIsTest, testingModeOn, withheld,
}: {
  caseId: string
  slotLabel: string
  teamRole: string
  clinical: boolean
  occupants: readonly Occupant[]
  candidates: readonly Candidate[]
  needsSupervisor: boolean
  caseIsTest: boolean
  testingModeOn: boolean
  withheld: boolean
}) {
  const [open, setOpen] = useState(false)
  const [endingId, setEndingId] = useState<string | null>(null)
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, startTransition] = useTransition()

  const inputStyle = { borderColor: '#DED5C6', background: '#FFFDF9', minHeight: 38 } as const

  function doAssign(formData: FormData) {
    formData.set('caseId', caseId)
    formData.set('teamRole', teamRole)
    startTransition(async () => {
      const r = await assignCaseRole(formData)
      setResult(r)
      if (r.ok) setOpen(false)
    })
  }

  function doEnd(formData: FormData) {
    formData.set('caseId', caseId)
    startTransition(async () => {
      const r = await endCaseRole(formData)
      setResult(r)
      if (r.ok) setEndingId(null)
    })
  }

  return (
    <div className="rounded-lg px-4 py-3.5" style={{ background: '#FAF8F3', border: '1px solid #EFE8DA' }}>
      <div className="flex flex-wrap items-center gap-2.5 mb-2">
        <span className="text-[13.5px] font-medium" style={{ color: '#2A3A2E' }}>{slotLabel}</span>
        <Pill tone={clinical ? 'neutral' : 'warn'}>
          {clinical ? `writes ${teamRole}` : `writes ${teamRole} — non-clinical`}
        </Pill>
        {occupants.length === 0 && (
          <span className="text-[12px]" style={{ color: '#7A8A7E' }}>Vacant</span>
        )}
        {!withheld && (
          <button
            type="button" onClick={() => { setOpen(!open); setResult(null) }}
            className="ml-auto text-[12.5px] px-3 py-1.5 rounded border"
            style={{ ...inputStyle, color: '#2E4636' }}
          >
            {open ? 'Cancel' : occupants.length > 0 ? 'Add another' : 'Assign'}
          </button>
        )}
      </div>

      {/* ── Who is in the slot ─────────────────────────────────────────── */}
      {occupants.length > 0 && (
        <ul className="space-y-2 mb-2">
          {occupants.map((o) => (
            <li key={o.roleId} className="rounded px-3 py-2.5" style={{ background: '#FFFDF9', border: '1px solid #EFE8DA' }}>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-[13px] font-medium" style={{ color: '#2A3A2E' }}>{o.name}</span>
                <AuthorityBadge state={o.authority} compact />
                {o.startedAt && (
                  <span className="text-[11px]" style={{ color: '#8A8A8A' }}>since {o.startedAt}</span>
                )}
                {!withheld && (
                  <button
                    type="button"
                    onClick={() => { setEndingId(endingId === o.roleId ? null : o.roleId); setResult(null) }}
                    className="ml-auto text-[12px] px-2.5 py-1 rounded border"
                    style={{ borderColor: '#E3B3AA', background: '#FFFDF9', color: '#7A2318' }}
                  >
                    {endingId === o.roleId ? 'Cancel' : 'End role'}
                  </button>
                )}
              </div>

              {needsSupervisor && (
                <p className="text-[11.5px]" style={{ color: o.hasSupervisor ? '#6A7A6E' : '#7A2318' }}>
                  {o.hasSupervisor
                    ? `Supervised by ${o.supervisorName ?? 'a practitioner whose name is not recorded'}`
                    : 'No named supervisor recorded for this supervised role'}
                </p>
              )}

              {/* Ending requires a reason. To replace someone, end them here
                  and then use Add another — both steps stay in the record. */}
              {endingId === o.roleId && (
                <form action={doEnd} className="mt-2.5 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="roleId" value={o.roleId} />
                  <label className="flex-1 min-w-[240px]">
                    <span className="block text-[11.5px] mb-1" style={{ color: '#6A7A6E' }}>
                      Reason for ending — required
                    </span>
                    <input
                      name="endReason" required
                      placeholder="e.g. replaced by the incoming Lead, or testing complete"
                      className="w-full text-[12.5px] px-2.5 py-2 rounded border" style={inputStyle}
                    />
                  </label>
                  <button
                    type="submit" disabled={pending}
                    className="text-[12.5px] font-medium px-3.5 py-2 rounded"
                    style={{ background: '#7A2318', color: '#FBEAE7', minHeight: 38 }}
                  >
                    {pending ? 'Ending…' : 'End this role'}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* ── Assign ──────────────────────────────────────────────────────── */}
      {open && !withheld && (
        <form action={doAssign} className="mt-1 space-y-2.5 rounded px-3 py-3"
          style={{ background: '#FFFDF9', border: '1px solid #EFE8DA' }}
        >
          <label className="block">
            <span className="block text-[11.5px] mb-1" style={{ color: '#6A7A6E' }}>Person</span>
            <select
              name="practitionerId" required
              className="w-full text-[12.5px] px-2.5 py-2 rounded border" style={inputStyle}
            >
              <option value="">Select a practitioner…</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <span className="block text-[11px] mt-1" style={{ color: '#8A8A8A' }}>
              Everyone is listed, including people the database will refuse. The refusal tells
              you what is missing.
            </span>
          </label>

          {needsSupervisor && (
            <label className="block">
              <span className="block text-[11.5px] mb-1" style={{ color: '#6A7A6E' }}>
                Supervisor (user id) — required for a student role
              </span>
              <input
                name="supervisorId"
                placeholder="Must already hold an active non-student role on this case"
                className="w-full text-[12.5px] px-2.5 py-2 rounded border font-mono" style={inputStyle}
              />
            </label>
          )}

          {caseIsTest && !testingModeOn && (
            <p className="text-[11.5px]" style={{ color: '#7A4E12' }}>
              Testing mode is off, so missing evidence will not be set aside on this test case.
            </p>
          )}

          <button
            type="submit" disabled={pending}
            className="text-[12.5px] font-medium px-3.5 py-2 rounded"
            style={{ background: pending ? '#D8D2C6' : '#2E4636', color: pending ? '#8A8A8A' : '#F4ECDD', minHeight: 38 }}
          >
            {pending ? 'Asking the database…' : `Assign to ${slotLabel}`}
          </button>
        </form>
      )}

      {result && (
        <div
          role="status"
          className="rounded px-3 py-2.5 text-[12.5px] leading-relaxed mt-2"
          style={
            result.ok
              ? { background: '#E8F1E6', border: '1px solid #BFD6BB', color: '#2E4636' }
              : result.refused
                ? { background: '#FDF6E6', border: '1px solid #D9A93E', color: '#6B4E12' }
                : { background: '#FBEAE7', border: '1px solid #E3B3AA', color: '#7A2318' }
          }
        >
          {result.refused && <strong className="block mb-0.5">The database refused.</strong>}
          {result.message}
        </div>
      )}
    </div>
  )
}
