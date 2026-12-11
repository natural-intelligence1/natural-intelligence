// ─── Intake / Case-taking — the operational Consultation Cockpit ────────────
//
// This page used to be two lines: render the Cockpit with a caseId and let it
// invent a fictional practitioner, a fictional client and a button to choose
// which practitioner you were. The component said on screen that nothing was
// saved, which made that honest. It is no longer the arrangement.
//
// Now this is a SERVER component. Before anything renders it:
//
//   1. establishes who is asking, and that they may open this case at all
//   2. reads their ACTUAL case role from case_team_roles
//   3. reads the open consultation and everything recorded in it
//   4. projects those rows back into the domain state the interface runs on
//
// That order matters. Step 4 is what makes a refresh, a sign-out or a new
// session on another machine RESUME rather than restart, and step 2 is what
// replaced the role selector: the database answers what authority the viewer
// holds, and the interface displays that answer instead of offering a choice.
//
// No fiction is passed, and no `preview` — so the selector is not disabled or
// hidden on this screen. It does not exist.

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createServerSupabaseClient } from '@natural-intelligence/db'
import {
  readConsultation,
} from './actions'
import { readViewerOnCase } from './viewer'
import { projectCockpitState, emptyProjection } from '@natural-intelligence/db/careRecord'
import { CockpitClient } from './CockpitClient'
import type {
  CockpitSubject, CockpitInitialState,
} from '@/components/cockpit/cockpitProps'
import { T } from '@/components/workspace/caseTheme'

export const metadata: Metadata = { title: 'Intake / Case-taking — NI Care' }

// The authority decision and the clinical record are both read per request.
// Caching either would serve one practitioner's case from another's visit.
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: { caseId: string } }) {
  const viewer = await readViewerOnCase(params.caseId)

  // The workspace layout has already run the same gate and rendered
  // notFound() on a refusal, so reaching here with null means the session
  // went away between the two reads. Same answer either way.
  if (!viewer) notFound()

  // A practitioner may be able to OPEN the case — a care link and consent are
  // enough for that — and still hold no case-team role on it. Case taking
  // needs the role, and the database would refuse every write without it. So
  // the honest thing is to say so here rather than render a workspace whose
  // every action fails.
  if (!viewer.caseRole) {
    return (
      <section style={{ padding: '18px 0' }}>
        <h2 style={{ fontSize: '17px', margin: '0 0 10px', color: T.text }}>
          Case taking is not open to you on this case
        </h2>
        <p style={{ fontSize: '13.5px', color: T.text2, lineHeight: 1.65, maxWidth: '620px' }}>
          You can see this case, but you do not hold an active role on its case team, so
          you cannot record case taking against it. This is not an error and nothing is
          wrong with the case — the role is granted by an administrator, and the database
          would refuse these writes without it.
        </p>
      </section>
    )
  }

  const consultation = await readConsultation(params.caseId)

  const subject: CockpitSubject = {
    caseId: params.caseId,
    takingActor: {
      actor: {
        id: viewer.practitionerId,
        displayName: viewer.displayName,
        role: viewer.caseRole === 'student' ? 'student' : 'practitioner',
      },
      caseRole: viewer.caseRole,
    },
    clientLine: viewer.clientLine,
    leadName: viewer.leadName,
    workReference: viewer.workReference,
  }

  // A failed READ is not an empty consultation, and must not be shown as one.
  // Rendering a blank Cockpit here would tell the practitioner this case has
  // no case taking, which is a clinical claim nothing has established.
  if (!consultation.ok) {
    return (
      <section style={{ padding: '18px 0' }}>
        <h2 style={{ fontSize: '17px', margin: '0 0 10px', color: T.text }}>
          The consultation record could not be read
        </h2>
        <p style={{ fontSize: '13.5px', color: T.text2, lineHeight: 1.65, maxWidth: '620px' }}>
          {consultation.message} Nothing has been changed. This is deliberately not shown
          as an empty consultation: a failed read and a case with no case taking look the
          same on screen, and only one of them would be true.
        </p>
      </section>
    )
  }

  const projection = consultation.value.session
    ? projectCockpitState({
        caseId: params.caseId,
        session: consultation.value.session,
        entries: consultation.value.entries,
        actor: subject.takingActor.actor,
      })
    : emptyProjection(params.caseId)

  const initial: CockpitInitialState = {
    record: projection.record,
    capture: projection.capture,
    safetyAsked: projection.safetyAsked,
    observations: projection.observations,
  }

  return (
    <>
      {/* Stored answers this build cannot display. Stated, not swallowed:
          only three streams are approved, the registry will change, and an
          answer NI cannot currently show is still one a client gave. */}
      {projection.unplaceableAnswers.length > 0 && (
        <p role="status" style={{
          fontSize: '12.5px', color: T.text2, lineHeight: 1.6,
          border: `1px solid ${T.faint}`, padding: '9px 12px', marginBottom: '12px',
        }}>
          {projection.unplaceableAnswers.length} stored{' '}
          {projection.unplaceableAnswers.length === 1 ? 'answer' : 'answers'} on this
          consultation {projection.unplaceableAnswers.length === 1 ? 'is' : 'are'} not shown
          below, because {projection.unplaceableAnswers.length === 1 ? 'its' : 'their'}{' '}
          question is outside the three streams this build can display.{' '}
          {projection.unplaceableAnswers.length === 1 ? 'It is' : 'They are'} unchanged in
          the case record.
        </p>
      )}
      <CockpitClient subject={subject} initial={initial} />
    </>
  )
}
