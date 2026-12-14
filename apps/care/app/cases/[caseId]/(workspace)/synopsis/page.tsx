import type { Metadata } from 'next'
import { NotYetAvailable } from '@/components/workspace/NotYetAvailable'

export const metadata: Metadata = { title: 'Factual Synopsis — NI Care' }

// ─── Why this is still a stub, precisely ────────────────────────────────────
//
// It is no longer "the builder exists but nothing calls it". buildFactualSynopsis
// is complete and tested, and projectSynopsisInput now assembles its input from
// a real Intake V1 case — transcribing medicines, timeline and safety items,
// refusing to group symptoms into concerns, and stating for every empty field
// whether nobody answered or the question was never asked.
//
// What blocks the PRACTITIONER view is access, and it is not a bug in this page:
//
//   · 0048 gave practitioners a scoped read of intake and BioHub.
//   · 0052 dropped those five policies, on an explicit coupling rule — apply it
//     ONLY with the de-identified review-pack rollout, because "applying it
//     alone removes practitioner access with nothing to replace it".
//   · 0052 is applied. The review-pack rollout is not. practitioner_review_packs
//     exists with its RLS and nothing anywhere generates a pack.
//
// Measured: a practitioner with real work history on a case sees 0 rows in
// intake_answers, intake_responses, biomarker_results, lab_reports and
// practitioner_review_packs.
//
// So there is no source a practitioner is permitted to read. Wiring this page
// to raw intake would need a migration reversing an approved safety floor, and
// synopsis.ts's own header forbids exactly that: "Live wiring must use the
// approved Sprint 3 data-access model — consent enforcement, the
// de-identification / review-pack boundary and the client_cases access
// controls." Reaching past it with the admin client would be the bypass that
// warning exists to prevent. Ledger D10 holds the decision.

export default function Page() {
  return (
    <NotYetAvailable
      title="Factual Synopsis"
      what="Read the factual synopsis assembled from what the client reported, section by section, with each fact attributed."
      domain={
        'The builder and the projection are both complete and tested: ' +
        'intakeV2/synopsis.buildFactualSynopsis and ' +
        'careRecord/projectSynopsisInput. What is missing is permission, not code. ' +
        'Migration 0052 removed practitioners’ read access to client intake and ' +
        'BioHub, on the condition that the de-identified review-pack rollout ' +
        'replaced it; 0052 was applied and the rollout was not, and nothing ' +
        'generates a review pack. A practitioner with work history on a case ' +
        'currently sees zero rows in intake, biomarkers, lab reports and review ' +
        'packs alike. Restoring a source is a Founder decision (ledger D10), not ' +
        'something this page may route around.'
      }
    />
  )
}
