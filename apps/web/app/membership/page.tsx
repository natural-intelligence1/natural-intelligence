/*
 * Membership & pricing — W2/W3 of the website mission.
 *
 * Copy is the approved wording from the handover's COPY.md, verbatim, with two
 * exceptions that lib/heldCopy.ts holds and explains: the held percentage claim
 * about where membership fees go is replaced by an unquantified purpose
 * statement, as the brief requires, until the accounting is settled.
 *
 * The guard in lib/heldCopy.test.ts scans this file along with every other, and
 * does not exempt comments — it caught an earlier draft of this very header for
 * quoting the claim it was explaining. That strictness is the point: a claim
 * sitting in a comment is one copy-paste from the markup.
 *
 * Every figure comes from the typed catalogue in @natural-intelligence/db/pricing
 * — the same one the Founder's admin preview reads — so a price cannot drift
 * between the public page and the internal record. None is written out by hand.
 *
 * No JavaScript: the FAQ uses native <details>, which is keyboard-accessible and
 * works with the script disabled.
 */
import type { Metadata } from 'next'
import Link from 'next/link'
import {
  MEMBERSHIP,
  MEMBERSHIP_HEADLINE,
  CARE_PRICES,
  standardLabel,
  memberLabel,
  formatPounds,
  type ServicePrice,
} from '@natural-intelligence/db/pricing'
import { MEMBERSHIP_BENEFIT, WHERE_THE_FEE_GOES, renderable } from '@/lib/heldCopy'

export const metadata: Metadata = {
  // The root layout's template already appends the brand, so naming it here
  // produced "Membership — Natural Intelligence — Natural Intelligence".
  title: 'Membership',
  description:
    'Learn for free whenever you like. Become a member to support community ' +
    'health education, get member pricing on NI Care when it opens, and help ' +
    'make care reachable for people experiencing financial hardship.',
}

// ─── The three tiers ─────────────────────────────────────────────────────────

const FREE_BENEFITS = [
  'Free community workshops',
  'NI Knowledge articles and guides',
  'Email updates on workshops and NI news',
]

const MEMBER_BENEFITS = [
  'Exclusive member offers',
  'Preferential NI Care prices · when NI Care opens',
  'Workshops and NI Knowledge to share with your family',
  'NI Circles: member groups by body system · coming soon',
  renderable(MEMBERSHIP_BENEFIT),
]

const ANNUAL_BENEFITS = [
  'All membership benefits',
  'One payment, one reminder before renewal',
]

// ─── NI Care, read from the one typed catalogue ──────────────────────────────

const CARE_SERVICES: { name: string; detail: string; price: ServicePrice }[] = [
  {
    name: 'Initial NI Care Review',
    detail:
      'A standalone episode of care: organised intake, your Health Story, ' +
      'practitioner preparation and review, a consultation, a Protocol signed ' +
      'by your practitioner, defined coordination and one defined follow-up.',
    price: CARE_PRICES.initial_care_review,
  },
  {
    name: 'Follow-up Review',
    detail: 'A further review of your progress.',
    price: CARE_PRICES.follow_up_review,
  },
  {
    name: 'Focused Check-in',
    detail: 'One defined matter.',
    price: CARE_PRICES.focused_check_in,
  },
  {
    name: 'Specialist Contribution',
    detail: 'Input from another NI specialist, scoped and agreed with you first.',
    price: CARE_PRICES.specialist_contribution,
  },
]

const FAQ = [
  {
    q: 'Do I need a card to join?',
    a:
      'No. You can create a free account, or register your interest in ' +
      'membership, without a card. When paid membership opens we will show you ' +
      'the price, the first payment date and how to cancel, and nothing is ' +
      'charged until you confirm.',
  },
  {
    q: 'How do I cancel?',
    a: 'In your account, in one click. No calls, no forms.',
  },
  {
    q: 'Where does my membership fee go?',
    a: renderable(WHERE_THE_FEE_GOES),
  },
  {
    q: 'Does membership include consultations?',
    a:
      'No. Membership gives you the member price on NI Care. Consultations are ' +
      'booked and paid for separately.',
  },
]

// ─── Pieces ──────────────────────────────────────────────────────────────────

function Tick() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="mt-1 h-4 w-4 flex-shrink-0 text-brand-default"
    >
      <path
        d="M3 8.5l3.5 3.5L13 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Benefits({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-6 space-y-3">
      {items.map((b) => (
        <li key={b} className="flex gap-3 text-sm text-text-secondary">
          <Tick />
          <span>{b}</span>
        </li>
      ))}
    </ul>
  )
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function MembershipPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      {/* ── Heading ───────────────────────────────────────────────────────── */}
      <header className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-text-brand">
          Membership
        </p>
        <h1 className="mt-3 font-display text-4xl font-semibold leading-tight text-text-primary sm:text-5xl">
          Belong to a community that makes good health reachable.
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-text-secondary">
          Learn for free whenever you like. Become a member to support community
          health education, get member pricing on NI&nbsp;Care when it opens, and
          help make care reachable for people experiencing financial hardship.
        </p>
      </header>

      {/* ── The three tiers ───────────────────────────────────────────────── */}
      <section aria-labelledby="tiers" className="mt-12">
        <h2 id="tiers" className="sr-only">
          Membership options
        </h2>
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Free */}
          <div className="flex flex-col rounded-2xl border border-border-default bg-surface-raised p-7">
            <h3 className="font-display text-2xl font-semibold text-text-primary">NI Free</h3>
            <p className="mt-4 font-display text-4xl font-semibold text-text-primary">
              {formatPounds(0)}
            </p>
            <p className="mt-2 text-sm text-text-muted">For everyone who wants to learn.</p>
            <Benefits items={FREE_BENEFITS} />
            <Link
              href="/signup"
              className="mt-8 inline-flex justify-center rounded-lg border border-brand-default px-5 py-3 text-sm font-semibold text-text-brand transition-colors hover:bg-brand-ultra"
            >
              Get free updates
            </Link>
          </div>

          {/* Membership — recommended */}
          <div className="relative flex flex-col rounded-2xl border-2 border-brand-default bg-surface-raised p-7 shadow-sm">
            <p className="absolute -top-3 left-7 rounded-full bg-brand-default px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-text-inverted">
              Recommended
            </p>
            <h3 className="font-display text-2xl font-semibold text-text-primary">
              NI Membership
            </h3>
            <p className="mt-4 font-display text-4xl font-semibold text-text-primary">
              {MEMBERSHIP_HEADLINE}
              <span className="ml-1 align-baseline text-base font-regular text-text-muted">
                /month
              </span>
            </p>
            <p className="mt-2 text-sm text-text-muted">Everything in Free, plus:</p>
            <Benefits items={MEMBER_BENEFITS} />
            {/*
              Not a payment link. Charging is not authorised, so this registers
              interest — W4's second journey — and the reassurance below is the
              brief's requirement, not decoration.
            */}
            <Link
              href="/membership/interest"
              className="mt-8 inline-flex justify-center rounded-lg bg-brand-default px-5 py-3 text-sm font-semibold text-text-inverted transition-colors hover:bg-brand-hover"
            >
              Become a member
            </Link>
            <p className="mt-3 text-center text-xs text-text-muted">
              Nothing is charged without your confirmation
            </p>
          </div>

          {/* Annual */}
          <div className="flex flex-col rounded-2xl border border-border-default bg-surface-raised p-7">
            <h3 className="font-display text-2xl font-semibold text-text-primary">
              Annual Membership
            </h3>
            <p className="mt-4 font-display text-4xl font-semibold text-text-primary">
              {formatPounds(MEMBERSHIP.yearly)}
              <span className="ml-1 align-baseline text-base font-regular text-text-muted">
                /year
              </span>
            </p>
            <p className="mt-2 text-sm text-text-muted">
              Everything in Membership, paid once a year. Two months&rsquo; worth
              less than paying monthly.
            </p>
            <Benefits items={ANNUAL_BENEFITS} />
            <Link
              href="/membership/interest?plan=annual"
              className="mt-8 inline-flex justify-center rounded-lg border border-brand-default px-5 py-3 text-sm font-semibold text-text-brand transition-colors hover:bg-brand-ultra"
            >
              Choose annual
            </Link>
          </div>
        </div>
        <p className="mt-6 text-sm text-text-muted">
          Have a promotional code? You can add it when you join.
        </p>
      </section>

      {/* ── NI Care prices ────────────────────────────────────────────────── */}
      <section aria-labelledby="care-prices" className="mt-16">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2
            id="care-prices"
            className="font-display text-3xl font-semibold text-text-primary"
          >
            NI Care prices
          </h2>
          <span className="rounded-full bg-surface-sunken px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
            Coming soon
          </span>
        </div>
        <p className="mt-3 max-w-3xl text-text-secondary">
          NI&nbsp;Care is open to members and non-members. Members pay the member
          price.{' '}
          <Link href="/ni-care" className="text-text-brand underline underline-offset-4">
            How NI&nbsp;Care works
          </Link>
        </p>

        {/* One table, readable on a phone: the header row is hidden below sm and
            each cell carries its own label instead. */}
        <div className="mt-6 overflow-hidden rounded-2xl border border-border-default bg-surface-raised">
          <table className="w-full text-left">
            <caption className="sr-only">
              NI Care working prices, standard and member
            </caption>
            <thead className="hidden border-b border-border-muted sm:table-header-group">
              <tr>
                <th scope="col" className="px-6 py-4 text-sm font-semibold text-text-primary">
                  Service
                </th>
                <th scope="col" className="px-6 py-4 text-right text-sm font-semibold text-text-primary">
                  Standard
                </th>
                <th scope="col" className="px-6 py-4 text-right text-sm font-semibold text-text-primary">
                  Member price
                </th>
              </tr>
            </thead>
            <tbody>
              {CARE_SERVICES.map((s) => (
                <tr
                  key={s.name}
                  className="block border-b border-border-muted last:border-0 sm:table-row"
                >
                  <th
                    scope="row"
                    className="block px-6 pt-5 text-left align-top sm:table-cell sm:py-5"
                  >
                    <span className="font-semibold text-text-primary">{s.name}</span>
                    {/*
                      font-REGULAR, not font-regular. This design system's weight
                      scale is light/regular/medium/semibold/bold, so Tailwind
                      never emits .font-regular and the class does nothing — which
                      left this text inheriting the browser's bold <th> and
                      nobody any the wiser. See lib/deadClasses.test.ts.
                    */}
                    <span className="mt-1 block max-w-prose text-sm font-regular text-text-secondary">
                      {s.detail}
                    </span>
                  </th>
                  <td className="block px-6 pt-3 sm:table-cell sm:py-5 sm:text-right sm:align-top">
                    <span className="text-xs uppercase tracking-wide text-text-muted sm:hidden">
                      Standard{' '}
                    </span>
                    <span className="font-semibold text-text-primary">
                      {standardLabel(s.price)}
                    </span>
                  </td>
                  <td className="block px-6 pb-5 pt-1 sm:table-cell sm:py-5 sm:text-right sm:align-top">
                    <span className="text-xs uppercase tracking-wide text-text-muted sm:hidden">
                      Member{' '}
                    </span>
                    <span className="font-semibold text-text-brand">
                      {memberLabel(s.price).replace(/^Members\s+/, '')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-4 max-w-3xl text-sm text-text-muted">
          Working prices. More complex requirements are scoped and agreed
          individually before anything begins. Final prices are confirmed before
          NI&nbsp;Care opens. NI&nbsp;Care is not a subscription: choose only what
          helps.
        </p>
      </section>

      {/* ── Subsidised care ───────────────────────────────────────────────── */}
      {/*
        Discreet by design, per W5: no hardship narrative is collected and the
        route asks for a name and one way to reach them, nothing more.
      */}
      <section
        aria-labelledby="hardship"
        className="mt-12 rounded-2xl border border-border-default bg-surface-muted p-7"
      >
        <h2 id="hardship" className="font-display text-xl font-semibold text-text-primary">
          Experiencing financial hardship?
        </h2>
        <p className="mt-3 max-w-3xl text-text-secondary">
          As NI&nbsp;Care opens, subsidised consultations will be funded through
          membership. Register your interest and we&rsquo;ll be in touch
          privately. We take you at your word.
        </p>
        <Link
          href="/membership/interest?purpose=subsidised_care"
          className="mt-5 inline-flex rounded-lg border border-brand-default px-5 py-3 text-sm font-semibold text-text-brand transition-colors hover:bg-brand-ultra"
        >
          Register interest
        </Link>
      </section>

      {/* ── Questions ─────────────────────────────────────────────────────── */}
      <section aria-labelledby="faq" className="mt-16">
        <h2 id="faq" className="font-display text-3xl font-semibold text-text-primary">
          Questions
        </h2>
        <div className="mt-6 divide-y divide-border-muted border-y border-border-muted">
          {FAQ.map(({ q, a }) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer items-center justify-between gap-4 font-semibold text-text-primary marker:content-none">
                {q}
                <span
                  aria-hidden="true"
                  className="text-text-muted transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-3xl text-text-secondary">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}
