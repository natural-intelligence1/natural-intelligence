// ─── TEMPORARY Founder review route — Consultation Cockpit V2 pilot ─────────
//
// WHY THIS EXISTS
//
// The cockpit's real home is /cases/[caseId]/intake, inside the practitioner
// Client Case Workspace. That route is gated by the care middleware on an
// active practitioner record, and the Founder does not have one — converting
// the Founder account into a practitioner was explicitly out of bounds, and
// weakening the middleware more so.
//
// So this route renders THE SAME COMPONENT from the same place in apps/care.
// It is not a second implementation and not an admin preview product: delete
// this file and the cockpit is untouched.
//
// WHY IT NEEDS NO AUTH CHANGE
//
// The care middleware gates only paths beginning /cases (see its line 27), so
// a route outside that prefix is reachable without a practitioner record. No
// middleware edit, no bypass, no new exemption.
//
// WHY IT IS OFF BY DEFAULT, AND NOW ALSO DEVELOPMENT-ONLY
//
// Reachable-without-a-practitioner-record is exactly the property that makes
// it useful for review and unsuitable for production. It renders only when
// COCKPIT_PILOT_REVIEW_ENABLED is set to '1', and 404s otherwise.
//
// A FLAG IS NO LONGER ENOUGH. It was, while the Cockpit persisted nothing:
// the worst a stray flag could do was show a fictional case. The Cockpit now
// writes to a clinical record, and this route also carries the fiction and
// the role selector — so a flag set in Production by mistake would put a
// "review as Lead" control on a production host. The guard is therefore
// isDevOnlyEnvironment() AND the flag: the environment check cannot be
// switched on by a configuration slip, and it refuses preview builds too.
//
// It still shows a FICTIONAL case and persists nothing — and that is now
// enforced by a type rather than by the absence of a write path. It passes
// `persistence: null`, so the component has nothing to write to; and it is
// the ONLY caller that passes `preview`, which is what makes the role
// selector exist here and nowhere else.

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isDevOnlyEnvironment } from '@natural-intelligence/db/environment'
import { ConsultationCockpit } from '@/components/cockpit/ConsultationCockpit'
import type { CockpitPreview, CockpitSubject, CockpitInitialState } from '@/components/cockpit/cockpitProps'
import { newCaptureState, type CaseRole, type CaseTakingActor } from '@natural-intelligence/db/cockpit'
import { T, FONT_DISPLAY } from '@/components/workspace/caseTheme'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Cockpit pilot review — NI Care',
  robots: { index: false, follow: false },
}

// THE FICTION, which used to live inside the component.
//
// Three actors, one per case role, so both completion paths can be seen from
// the start. Invented people and an invented client: nothing here resembles a
// real record, and none of it can reach a database, because this page passes
// no persistence.
const PREVIEW: CockpitPreview = {
  actors: {
    lead: {
      actor: { id: 'prac-lead', displayName: 'Amara Okafor', role: 'practitioner' },
      caseRole: 'lead',
    },
    care_team: {
      actor: { id: 'prac-1', displayName: 'Elin Marsh', role: 'practitioner' },
      caseRole: 'care_team',
    },
    student: {
      actor: { id: 'stu-1', displayName: 'T. Reyes', role: 'student', supervisorId: 'prac-lead' },
      caseRole: 'student',
    },
  } as Record<CaseRole, CaseTakingActor>,
  clientLine: 'Rosa Penhallow · 47',
  leadName: 'Amara Okafor',
  workReference: 'NI-W-0217',
}

const PREVIEW_CASE_ID = 'demo-case'

const PREVIEW_SUBJECT: CockpitSubject = {
  caseId: PREVIEW_CASE_ID,
  takingActor: PREVIEW.actors.care_team,
  clientLine: PREVIEW.clientLine,
  leadName: PREVIEW.leadName,
  workReference: PREVIEW.workReference,
}

// Starts empty, every time. There is nothing to resume because there is
// nothing stored — which is the honest behaviour for a preview and is what
// the component's banner says when persistence is null.
const PREVIEW_INITIAL: CockpitInitialState = {
  record: null,
  capture: newCaptureState(PREVIEW_CASE_ID),
  safetyAsked: {},
  observations: [],
}

export default function Page() {
  // Two independent conditions, and the environment one is not configurable:
  // a flag set in Production cannot bring this route up.
  if (!isDevOnlyEnvironment()) notFound()
  if (process.env.COCKPIT_PILOT_REVIEW_ENABLED !== '1') notFound()

  return (
    <main style={{ minHeight: '100vh', background: T.page, color: T.text }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '28px 24px 64px' }}>
        <header style={{ marginBottom: '22px' }}>
          <p style={{
            fontSize: '10.5px', textTransform: 'uppercase', letterSpacing: '0.14em',
            color: T.muted, margin: '0 0 5px',
          }}>
            Temporary Founder review route
          </p>
          <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: '27px', color: T.text, margin: '0 0 8px' }}>
            Consultation Cockpit V2 · pilot
          </h1>
          <p style={{ fontSize: '13px', color: T.text2, margin: 0, lineHeight: 1.6, maxWidth: '760px' }}>
            This renders the same component as{' '}
            <code style={{ fontSize: '12px', color: T.goldInk }}>/cases/[caseId]/intake</code>, which is
            the cockpit&rsquo;s real home inside the practitioner case workspace. That route is gated
            on an active practitioner record; this one exists only so it can be reviewed without
            one. It is off unless <code style={{ fontSize: '12px' }}>COCKPIT_PILOT_REVIEW_ENABLED=1</code>,
            and it is safe to delete.
          </p>
        </header>

        {/* persistence={null}: nothing to write to, and the component says
            so on screen rather than implying a save. preview={PREVIEW}: the
            only call in the codebase that supplies one. */}
        <ConsultationCockpit
          subject={PREVIEW_SUBJECT}
          initial={PREVIEW_INITIAL}
          persistence={null}
          preview={PREVIEW}
        />
      </div>
    </main>
  )
}
