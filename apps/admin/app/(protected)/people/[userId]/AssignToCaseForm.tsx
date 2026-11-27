'use client'

import { useState, useTransition } from 'react'
import { assignCaseRole, type ActionResult } from '@/app/actions/cockpit'

// ─── Assign a person to a case ───────────────────────────────────────────────
//
// It asks. It does not pre-judge.
//
// There is no client-side eligibility check here, and that is the point: the
// form will happily submit a request the database will refuse, and then show
// the refusal in full. A greyed-out button would be this component's opinion
// about authority, and its opinion is worth nothing — 0071's is the only one
// that governs anything.
//
// The one thing it does enforce is the shape of the request: a supervised role
// needs a named supervisor, which is a form-completeness rule, not an
// authority rule.

interface CaseOption { id: string; label: string; isTest: boolean }
interface SlotOption { slot: string; label: string; role: string; clinical: boolean }

export function AssignToCaseForm({
  practitionerId, practitionerName, cases, slots, testingModeOn,
}: {
  practitionerId: string
  practitionerName: string
  cases: readonly CaseOption[]
  slots: readonly SlotOption[]
  testingModeOn: boolean
}) {
  const [slot, setSlot] = useState(slots[0]?.slot ?? '')
  const [caseId, setCaseId] = useState('')
  const [supervisorId, setSupervisorId] = useState('')
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, startTransition] = useTransition()

  const chosen = slots.find((s) => s.slot === slot)
  const chosenCase = cases.find((c) => c.id === caseId)
  const needsSupervisor = chosen?.role === 'student'

  function submit(formData: FormData) {
    formData.set('practitionerId', practitionerId)
    formData.set('teamRole', chosen?.role ?? '')
    startTransition(async () => setResult(await assignCaseRole(formData)))
  }

  const inputStyle = {
    borderColor: '#DED5C6', background: '#FFFDF9', minHeight: 40,
  } as const

  return (
    <form action={submit} className="space-y-3">
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: '#6A7A6E' }}>Case</span>
          <select
            name="caseId" required value={caseId}
            onChange={(e) => setCaseId(e.target.value)}
            className="w-full text-[13px] px-2.5 py-2 rounded border" style={inputStyle}
          >
            <option value="">Select a case…</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: '#6A7A6E' }}>Role</span>
          <select
            value={slot} onChange={(e) => setSlot(e.target.value)}
            className="w-full text-[13px] px-2.5 py-2 rounded border" style={inputStyle}
          >
            {slots.map((s) => (
              <option key={s.slot} value={s.slot}>
                {s.label}{s.clinical ? '' : ' — non-clinical'}
              </option>
            ))}
          </select>
        </label>
      </div>

      {needsSupervisor && (
        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: '#6A7A6E' }}>
            Supervisor (user id) — required for a student role
          </span>
          <input
            name="supervisorId" value={supervisorId}
            onChange={(e) => setSupervisorId(e.target.value)}
            placeholder="The user id of someone already holding a non-student role on this case"
            className="w-full text-[13px] px-2.5 py-2 rounded border font-mono" style={inputStyle}
          />
          <span className="block text-[11px] mt-1" style={{ color: '#8A8A8A' }}>
            The database requires the supervisor to already hold an active non-student role on
            this case. Assign the Lead first.
          </span>
        </label>
      )}

      {/* Context, not permission. It describes what the database will be asked,
          so a refusal afterwards is not a surprise. */}
      {chosenCase && !chosenCase.isTest && (
        <p className="text-[12px]" style={{ color: '#7A4E12' }}>
          This is a live case. Testing mode does not apply to it, so this assignment will
          need genuine professional eligibility.
        </p>
      )}
      {chosenCase?.isTest && !testingModeOn && (
        <p className="text-[12px]" style={{ color: '#7A4E12' }}>
          This is a designated test case, but testing mode is off, so missing evidence will
          not be set aside and the database may refuse.
        </p>
      )}

      <div className="flex items-center gap-3 pt-1">
        <button
          type="submit" disabled={pending || !caseId}
          className="text-[13px] font-medium px-4 py-2 rounded"
          style={{
            background: pending || !caseId ? '#D8D2C6' : '#2E4636',
            color: pending || !caseId ? '#8A8A8A' : '#F4ECDD',
            minHeight: 40,
            cursor: pending || !caseId ? 'not-allowed' : 'pointer',
          }}
        >
          {pending ? 'Asking the database…' : `Assign ${practitionerName}`}
        </button>
        <span className="text-[11.5px]" style={{ color: '#8A8A8A' }}>
          The database has the final say.
        </span>
      </div>

      {result && (
        <div
          role="status"
          className="rounded-lg px-4 py-3 text-[12.5px] leading-relaxed mt-1"
          style={
            result.ok
              ? { background: '#E8F1E6', border: '1px solid #BFD6BB', color: '#2E4636' }
              : result.refused
                ? { background: '#FDF6E6', border: '1px solid #D9A93E', color: '#6B4E12' }
                : { background: '#FBEAE7', border: '1px solid #E3B3AA', color: '#7A2318' }
          }
        >
          {result.refused && (
            <strong className="block mb-1">The database refused this assignment.</strong>
          )}
          {result.message}
        </div>
      )}
    </form>
  )
}
