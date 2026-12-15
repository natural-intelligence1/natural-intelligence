/*
 * Register interest — the destination every membership and NI Care call to
 * action leads to.
 *
 * It does not yet collect anything, and that is deliberate rather than
 * unfinished. The table that would hold an interest registration is migration
 * 0083, which is written and locally proven but UNAPPLIED, pending Founder
 * authorisation. A form posting into nothing would be worse than no form: it
 * would take a person's details, promise to be in touch, and discard them.
 *
 * So the page does the honest thing. It says plainly what is open, what is not,
 * and what will happen — and it offers the free account, which genuinely works
 * today and is the thing a person can actually do. When 0083 is applied, the
 * form replaces the notice; the copy around it already holds.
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
        <Link
          href="/apply"
          className="mt-8 inline-flex rounded-xl bg-brand-default px-5 py-3 text-sm font-semibold text-text-inverted transition-colors hover:bg-brand-hover"
        >
          Apply to join the network
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-20">
      <h1 className="font-display text-4xl text-text-primary">{heading}</h1>
      <p className="mt-6 text-lg leading-relaxed text-text-secondary">{body}</p>

      <div className="mt-10 rounded-2xl border border-border-default bg-surface-raised p-8">
        <h2 className="font-semibold text-text-primary">
          We are not collecting details yet
        </h2>
        <p className="mt-3 text-text-secondary">
          We would rather tell you that than take your email and leave it
          somewhere until we are ready. Registering interest will open shortly,
          on this page.
        </p>
        <p className="mt-4 text-text-secondary">
          In the meantime, a free account is open now. It costs nothing, needs no
          card, and gives you the workshops and the library — and it means we can
          reach you when membership opens.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl bg-brand-default px-5 py-3 text-sm font-semibold text-text-inverted transition-colors hover:bg-brand-hover"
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
