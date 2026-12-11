// ─── Practitioner case workspace — shell ─────────────────────────────────────
// One longitudinal case, ten destinations, one frame.
//
// This is a ROUTE GROUP, (workspace), on purpose. /cases/[caseId]/reasoning
// and /cases/[caseId]/work/[workId] already exist and render their own TopBar
// and <main>. A plain [caseId]/layout.tsx would wrap those too and give them
// two top bars. The group applies this shell only to the sections below it
// and leaves the existing routes exactly as they are.
//
// AUTH IS NOT INHERITED, which is the correction this file carries.
//
// The earlier version said "auth: inherited — apps/care middleware already
// gates every route on an active practitioner record, so there is no
// additional gate here". The first half is true and the conclusion does not
// follow. That middleware proves the viewer is an ACTIVE PRACTITIONER; it
// never looks at which case they are opening. With a fixture behind the shell
// that was harmless, because every case id rendered the same invented person.
// Against live records it would have let any active practitioner open any case
// id they could guess or were sent a link to.
//
// So the real gate runs here, once, before any case content renders, and it is
// the database's own can_access_case_care_profile — care link, team role,
// effective eligibility, consent, and a student's supervisor. See
// packages/db/src/careRecord/caseWorkspace.ts for why the gate and the read
// are a single call.
//
// A refusal renders notFound(), not an explanation. "This case exists but you
// may not see it" is itself a disclosure about someone else's care
// relationships, so a practitioner who is not on the team is told the same
// thing they would be told about a case id that never existed.

import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createServerSupabaseClient, createAdminClient } from '@natural-intelligence/db'
import { loadCaseWorkspaceHeader } from '@natural-intelligence/db/careRecord'
import { TopBar } from '@/components/TopBar'
import { CaseSectionNav } from '@/components/workspace/CaseSectionNav'
import { CaseHeader } from '@/components/workspace/CaseHeader'
import { T } from '@/components/workspace/caseTheme'

export const metadata: Metadata = { title: 'Case — NI Care' }

// The gate reads the session and the database on every request. Caching the
// shell would cache an authority decision, which is the one thing here that
// must never be served from a previous visitor's result.
export const dynamic = 'force-dynamic'

export default async function CaseWorkspaceLayout({
  children, params,
}: {
  children: React.ReactNode
  params: { caseId: string }
}) {
  const result = await loadCaseWorkspaceHeader(
    createServerSupabaseClient(),  // the gate runs as the practitioner
    createAdminClient(),           // used only after it passes
    params.caseId,
  )

  if (result.state === 'refused') notFound()
  const c = result.header

  return (
    <main style={{ minHeight: '100vh', background: T.page, color: T.text }}>
      {/* Reused as-is: the existing care top bar, with its breadcrumb back to
          the inbox. The practitioner's route out of a case already existed.
          The breadcrumb carries the pseudonymous reference, never a name. */}
      <TopBar breadcrumb={[{ label: c.reference }]} />

      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 24px 64px' }}>
        {/* Stage, next review and age band are genuinely not established for a
            case at this point in the pathway, so nothing is passed for them
            and the header says so rather than printing a plausible date. */}
        <CaseHeader
          reference={c.reference}
          status={c.status}
          lead={c.lead?.name ?? null}
          leadCredential={c.lead?.category ?? null}
        />

        <div className="ni-case-workspace-body" style={{ display: 'flex', gap: '32px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <CaseSectionNav caseId={params.caseId} />
          <div style={{ flex: '1 1 520px', minWidth: 0 }}>{children}</div>
        </div>
      </div>
    </main>
  )
}
