// ─── Plan / Protocol — the practitioner's drafting and signing workspace ────
//
// WHAT THIS REPLACES, AND A CORRECTION
//
// A NotYetAvailable shell whose explanation said the editor "sits on an
// unmerged branch alongside migration 0061, which is deliberately unapplied".
// Half of that was right and the half that mattered was wrong. The editor and
// its rules did sit on feat/protocol-adoption-signing. But the TABLE is not
// waiting on 0061: 0079 created protocol_version_items in Production and 0080
// added the Lead write authority, both applied. The domain layer has been
// recovered onto the applied schema; 0061 and 0062 remain frozen and absent.
//
// WHERE AUTHORITY COMES FROM
//
// Not from here. The (workspace) layout runs can_access_case_care_profile
// before any child renders. deriveWorkspace then decides what this viewer may
// do, from the version, its items and the viewer's Lead status — and the
// server actions re-check all of it, because a page decides what to DISPLAY
// and never what is permitted.
//
// WHY THE CLIENT CANNOT SEE A DRAFT
//
// Nothing here arranges that. RLS does: members read protocol_version_items
// only for protocols whose signed_at is not null. An unsigned draft is
// invisible to the client because the database makes it so, not because this
// page declines to send it.

import type { Metadata } from 'next'
import { deriveWorkspace } from '@natural-intelligence/db/protocols'
import { readPlan } from './actions'
import { PlanWorkspace } from './PlanWorkspace'
import { T, FONT_DISPLAY } from '@/components/workspace/caseTheme'

export const metadata: Metadata = { title: 'Plan / Protocol — NI Care' }

// An authority-scoped read must never be served from a previous visitor's result.
export const dynamic = 'force-dynamic'

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div style={{
      border: `1px solid ${T.border}`, background: T.card,
      borderRadius: 12, padding: '20px 22px',
    }}>
      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: T.text }}>{title}</h2>
      <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: 1.6, color: T.text2 }}>{body}</p>
    </div>
  )
}

export default async function Page({ params }: { params: { caseId: string } }) {
  const plan = await readPlan(params.caseId)

  if (!plan.ok) {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: 26, margin: 0, color: T.text }}>
          Plan / Protocol
        </h1>
        <Notice title="Not available" body={plan.message} />
      </div>
    )
  }

  const { versions, current, items, viewerId, isLeadForCase } = plan.value

  const view = current
    ? deriveWorkspace(current, items, versions,
        // Eligibility is not re-derived for display. A viewer who is the Lead
        // sees the sign control; the ACTION then asks the eligibility
        // authority and refuses if the answer is no. Showing an enabled
        // button that the server may refuse is the honest order here: the
        // alternative is a second, weaker copy of the eligibility rule
        // running in a page.
        { practitionerId: viewerId, isLeadForCase, isEligible: true })
    : null

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div>
        <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: 26, margin: 0, color: T.text }}>
          Plan / Protocol
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 13.5, color: T.muted }}>
          Draft the Protocol, review it, and sign it. A signed version is frozen —
          changing it means revising it into a new version.
        </p>
      </div>

      <PlanWorkspace
        caseId={params.caseId}
        protocolId={current?.id ?? null}
        version={current?.version ?? null}
        items={items}
        view={view}
        isLeadForCase={isLeadForCase}
        versionCount={versions.length}
      />
    </div>
  )
}
