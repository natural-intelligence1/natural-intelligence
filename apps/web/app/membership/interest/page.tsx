/*
 * Register interest — the destination every membership and NI Care call to
 * action leads to.
 *
 * It collects a first name and one way to reply, and nothing else. Migration
 * 0083 is APPLIED, so a registration now lands in a real table that an
 * administrator can act on — which is what makes the form honest. Until it was
 * applied this page deliberately collected nothing, because a form posting into
 * nowhere would take a person's details, promise to be in touch, and discard
 * them.
 *
 * The free account still sits alongside it, because it is the thing a person
 * can actually use today rather than a promise about later.
 *
 * The purposes match 0083's CHECK constraint exactly, so the form that lands
 * here later needs no new vocabulary.
 *
 * W4 forbids asking for health histories, symptoms, medical documents or
 * hardship narratives at a public entry point. Nothing on this page asks for
 * any of them, and the subsidised-care route in particular is worded to take
 * the person at their word rather than make them explain themselves.
 */
import type { Metadata } from 'next'
import Link from 'next/link'
import { InterestForm } from '@/components/interest-form'

export const metadata: Metadata = {
  title: 'Register interest',
  description:
    'Tell us you are interested in NI Membership or NI Care, and we will let ' +
    'you know when it opens.',
  // Not a page to surface in search: it is a step inside a journey, and the
  // proposition itself lives on /membership and /ni-care.
  robots: { index: false, follow: true },
}

/** Matches the purpose CHECK constraint in migration 0083. */
type Purpose =
  | 'membership'
  | 'ni_care'
  | 'subsidised_care'
  | 'practitioner_recruitment'

const PURPOSES: Record<Purpose, { heading: string; body: string }> = {
  membership: {
    heading: 'Membership opens soon.',
    body:
      'Membership is not open for sign-up yet. When it opens you will be able ' +
      'to join in a couple of minutes, and we will tell you the price, the ' +
      'billing date and how to cancel before you are asked for anything.',
  },
  ni_care: {
    heading: 'NI Care is opening in phases.',
    body:
      'NI Care is not open for requests yet. When it opens, a request takes a ' +
      'short set of questions about what you would like help with — and ' +
      'nothing more than that until a verified practitioner is working with ' +
      'you.',
  },
  subsidised_care: {
    heading: 'Subsidised care, when NI Care opens.',
    body:
      'Subsidised consultations will be funded through membership as NI Care ' +
      'opens. When that route is ready we will speak with you privately. You ' +
      'will not be asked to prove anything or explain your circumstances in a ' +
      'form — we take you at your word.',
  },
  practitioner_recruitment: {
    heading: 'Working with NI.',
    body:
      'We are building a small, verified private network rather than a public ' +
      'marketplace. The practitioner route is open now and is the right place ' +
      'to start.',
  },
}

function readPurpose(value: string | string[] | undefined): Purpose {
  const v = Array.isArray(value) ? value[0] : value
  return v && v in PURPOSES ? (v as Purpose) : 'membership'
}

export default function RegisterInterestPage({
  searchParams,
}: {
  searchParams: { purpose?: string | string[]; plan?: string | string[] }
}) {
  const purpose = readPurpose(searchParams.purpose)
  const { heading, body } = PURPOSES[purpose]

  if (purpose === 'practitioner_recruitment') {
    return (
      <div className="mx-auto max-w-3xl px-6 py-20">
        <h1 className="font-display text-4xl text-text-primary">{heading}</h1>
        <p className="mt-6 text-lg leading-relaxed text-text-secondary">{body}</p>
        {/* W4 asks the public recruitment entry to take basic professional
            contact and interest only. The detailed application — credentials,
            insurance, scope, a bio and a statement of motivation — is preserved
            at /apply for the authenticated stage that follows, and is offered
            here for anyone ready to go straight to it. */}
        <InterestForm purpose="practitioner_recruitment" source="web:apply-entry" />

        <div className="mt-8 rounded-2xl border border-border-default bg-surface-raised p-6">
          <h2 className="font-semibold text-text-primary">
            Ready to apply in full?
          </h2>
          <p className="mt-2 text-text-secondary">
            The full application asks about your credentials, insurance and
            scope of practice. It takes longer, and you will need your
            registration details to hand.
          </p>
          <Link
            href="/apply"
            className="mt-5 inline-flex rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-muted"
          >
            Go to the full application
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-20">
      <h1 className="font-display text-4xl text-text-primary">{heading}</h1>
      <p className="mt-6 text-lg leading-relaxed text-text-secondary">{body}</p>

      <InterestForm purpose={purpose} />

      <div className="mt-8 rounded-2xl border border-border-default bg-surface-raised p-6">
        <h2 className="font-semibold text-text-primary">
          Or start with a free account
        </h2>
        <p className="mt-2 text-text-secondary">
          It costs nothing, needs no card, and opens the workshops and the
          library today — rather than when this does.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-muted"
          >
            Create a free account
          </Link>
          <Link
            href="/membership"
            className="rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-muted"
          >
            Back to membership
          </Link>
        </div>
      </div>

      <p className="mt-8 text-sm text-text-muted">
        Nothing on this page asks about your health, and nothing here charges
        you.
      </p>
    </div>
  )
}
