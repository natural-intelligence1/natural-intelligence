'use client'
// ─── The Protocol editor, review and signature surface ─────────────────────
//
// Every decision this component renders was made elsewhere. `view` arrives
// from deriveWorkspace, and the server actions re-check the same rules before
// writing. Nothing here works out whether a signature is permitted; it only
// shows the answer and the reason when the answer is no.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { ProtocolVersionItem, WorkspaceView, ProtocolItemType }
  from '@natural-intelligence/db/protocols'
import { ITEM_TYPES } from '@natural-intelligence/db/protocols'
import { createPlanDraft, addPlanItem, removePlanItem, signPlan } from './actions'
import { T, FONT_DISPLAY } from '@/components/workspace/caseTheme'

const card = {
  border: `1px solid ${T.border}`, background: T.card,
  borderRadius: 12, padding: '20px 22px',
} as const

const label = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: T.text2, marginBottom: 5, letterSpacing: '0.01em',
} as const

const input = {
  width: '100%', padding: '9px 11px', fontSize: 14,
  border: `1px solid ${T.border}`, borderRadius: 8,
  background: T.page, color: T.text,
} as const

const button = (tone: 'primary' | 'quiet') => ({
  padding: '9px 16px', fontSize: 13.5, fontWeight: 600, borderRadius: 8,
  cursor: 'pointer',
  border: `1px solid ${tone === 'primary' ? T.goldInk : T.border}`,
  background: tone === 'primary' ? T.gold : T.card,
  color: tone === 'primary' ? '#FFFFFF' : T.text2,
}) as const

const TYPE_LABEL: Record<ProtocolItemType, string> = {
  supplement: 'Supplement', lifestyle: 'Lifestyle', nutrition: 'Nutrition',
  test: 'Test', practitioner: 'Practitioner action',
}

export function PlanWorkspace({
  caseId, protocolId, version, items, view, isLeadForCase, versionCount,
}: {
  caseId: string
  protocolId: string | null
  version: number | null
  items: ProtocolVersionItem[]
  view: WorkspaceView | null
  isLeadForCase: boolean
  versionCount: number
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [draft, setDraft] = useState<{ name: string; item_type: ProtocolItemType; dose: string; timing: string; instructions: string }>(
    { name: '', item_type: 'supplement', dose: '', timing: '', instructions: '' })

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) => {
    setError(null)
    start(async () => {
      const r = await fn()
      if (!r.ok) { setError(r.message ?? 'That did not work.'); return }
      router.refresh()
    })
  }

  // ── No Protocol yet ──────────────────────────────────────────────────────
  if (!protocolId || !view) {
    return (
      <div style={card}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: T.text }}>
          No Protocol on this case yet
        </h2>
        <p style={{ margin: '8px 0 16px', fontSize: 14, lineHeight: 1.6, color: T.text2 }}>
          {isLeadForCase
            ? 'Give the Protocol a name to start the first draft. Only the active Lead Responsible Practitioner can draft or sign it.'
            : 'Only the active Lead Responsible Practitioner for this case can draft the Protocol.'}
        </p>
        {isLeadForCase && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 260px' }}>
              <label style={label} htmlFor="protocol-name">Protocol name</label>
              <input id="protocol-name" style={input} value={name}
                placeholder="e.g. Initial gut and energy plan"
                onChange={(e) => setName(e.target.value)} />
            </div>
            <button type="button" style={button('primary')}
              disabled={pending || name.trim() === ''}
              onClick={() => run(() => createPlanDraft(caseId, name))}>
              {pending ? 'Starting…' : 'Start draft'}
            </button>
          </div>
        )}
        {error && <p style={{ marginTop: 12, fontSize: 13.5, color: T.warnText }}>{error}</p>}
      </div>
    )
  }

  const active = items.filter((i) => i.is_active)
  const signed = view.phase === 'signed'

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {/* State banner — the words come from deriveWorkspace, not from here. */}
      <div style={{
        ...card,
        background: signed ? T.okBg : T.goldWash,
        borderColor: signed ? T.okBorder : T.goldPale,
        padding: '13px 18px',
      }}>
        <strong style={{ fontSize: 13.5, color: signed ? T.okText : T.goldInk }}>
          {view.stateLabel}
        </strong>
        {versionCount > 1 && (
          <span style={{ marginLeft: 10, fontSize: 12.5, color: T.muted }}>
            {versionCount} versions on this case
          </span>
        )}
      </div>

      {/* Items */}
      <div style={card}>
        <h2 style={{ fontFamily: FONT_DISPLAY, margin: '0 0 14px', fontSize: 18, color: T.text }}>
          Protocol items {version !== null && <span style={{ fontSize: 13, color: T.muted }}>· v{version}</span>}
        </h2>

        {active.length === 0 && (
          <p style={{ margin: 0, fontSize: 14, color: T.muted }}>
            Nothing in this version yet.
          </p>
        )}

        {active.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
            {active.map((it) => (
              <li key={it.id} style={{
                border: `1px solid ${T.border}`, borderRadius: 10,
                padding: '12px 14px', background: T.sunken,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: T.text }}>{it.name}</div>
                    <div style={{ fontSize: 12.5, color: T.muted, marginTop: 3 }}>
                      {TYPE_LABEL[it.item_type] ?? it.item_type}
                      {it.dose ? ` · ${it.dose}` : ''}
                      {it.timing ? ` · ${it.timing}` : ''}
                      {it.duration_weeks ? ` · ${it.duration_weeks} weeks` : ''}
                    </div>
                    {it.instructions && (
                      <p style={{ margin: '7px 0 0', fontSize: 13.5, lineHeight: 1.55, color: T.text2 }}>
                        {it.instructions}
                      </p>
                    )}
                  </div>
                  {view.canEdit && (
                    <button type="button" style={button('quiet')} disabled={pending}
                      onClick={() => run(() => removePlanItem(caseId, it.id))}>
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Add an item — only while unsigned */}
      {view.canEdit && (
        <div style={card}>
          <h2 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 600, color: T.text }}>
            Add an item
          </h2>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <div>
              <label style={label} htmlFor="item-name">Name</label>
              <input id="item-name" style={input} value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div>
              <label style={label} htmlFor="item-type">Type</label>
              <select id="item-type" style={input} value={draft.item_type}
                onChange={(e) => setDraft({ ...draft, item_type: e.target.value as ProtocolItemType })}>
                {ITEM_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
            </div>
            <div>
              <label style={label} htmlFor="item-dose">Dose</label>
              <input id="item-dose" style={input} value={draft.dose}
                onChange={(e) => setDraft({ ...draft, dose: e.target.value })} />
            </div>
            <div>
              <label style={label} htmlFor="item-timing">Timing</label>
              <input id="item-timing" style={input} value={draft.timing}
                onChange={(e) => setDraft({ ...draft, timing: e.target.value })} />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <label style={label} htmlFor="item-instructions">Instructions for the client</label>
            <textarea id="item-instructions" style={{ ...input, minHeight: 68, resize: 'vertical' }}
              value={draft.instructions}
              onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} />
          </div>
          <div style={{ marginTop: 14 }}>
            <button type="button" style={button('primary')}
              disabled={pending || draft.name.trim() === ''}
              onClick={() => run(async () => {
                const r = await addPlanItem(caseId, protocolId, {
                  name: draft.name,
                  item_type: draft.item_type,
                  dose: draft.dose || null,
                  timing: draft.timing || null,
                  instructions: draft.instructions || null,
                })
                if (r.ok) setDraft({ name: '', item_type: 'supplement', dose: '', timing: '', instructions: '' })
                return r
              })}>
              {pending ? 'Adding…' : 'Add item'}
            </button>
          </div>
        </div>
      )}

      {/* Signature */}
      <div style={card}>
        <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, color: T.text }}>
          Signature
        </h2>
        {signed ? (
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: T.text2 }}>
            Signed{view.provenance.signedAt
              ? ` on ${new Date(view.provenance.signedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
              : ''}. The client can see this version. Changing it means revising
            it into a new version, which leaves this one intact.
          </p>
        ) : (
          <>
            <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.6, color: T.text2 }}>
              Signing freezes this version and releases it to the client. It
              cannot be edited afterwards.
            </p>
            {view.signBlockedMessage && (
              <p style={{
                margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.6,
                color: T.warnText, background: T.warnBg,
                border: `1px solid ${T.warnBorder}`, borderRadius: 8, padding: '10px 12px',
              }}>
                {view.signBlockedMessage}
              </p>
            )}
            <button type="button" style={button('primary')}
              disabled={pending || !view.canSign}
              onClick={() => run(() => signPlan(caseId, protocolId))}>
              {pending ? 'Signing…' : 'Sign this Protocol'}
            </button>
          </>
        )}
      </div>

      {error && (
        <p style={{
          margin: 0, fontSize: 13.5, color: T.warnText, background: T.warnBg,
          border: `1px solid ${T.warnBorder}`, borderRadius: 8, padding: '10px 12px',
        }}>
          {error}
        </p>
      )}
    </div>
  )
}
