/*
 * NI Care — the public explanation of the service.
 *
 * Every word of the client-facing copy is the approved handover wording from
 * COPY.md, including the safety footnote and the "Alongside your GP" standard.
 * Nothing here was written to sound good: the five steps and the six standards
 * describe how NI Care actually works, and changing them is a clinical and
 * governance decision, not a copy edit.
 *
 * The price table is the shared component, so the figures cannot drift from the
 * membership page or from the Founder's admin preview — all three read the one
 * typed catalogue.
 *
 * NI Care is not open. Every call to action leads to registering interest, not
 * to a booking or a payment, and the page says so in its own badge.
 */
import type { Metadata } from 'next'
import Link from 'next/link'
import { CarePriceTable, WORKING_PRICES_NOTE } from '@/components/care-price-table'

export const metadata: Metadata = {
  title: 'NI Care',
  description:
    'A coordinated, multidisciplinary health service. You ask once, and we ' +
    'bring the right professional expertise to you.',
}

const STEPS = [
  {
    n: '1',
    name: 'Request NI Care',
    detail: "Answer a short set of questions about what you'd like help with.",
  },
  {
    n: '2',
    name: 'Get your reference',
    detail: 'A private reference number. We keep you updated as things move.',
  },
  {
    n: '3',
    name: 'We coordinate',
    detail: 'Our team allocates your case to a suitable, verified practitioner.',
  },
  {
    n: '4',
    name: 'Your practitioner leads',
    detail:
      'They review your case, ask any further questions, and sign off your plan.',
  },
  {
    n: '5',
    name: 'Follow-up, together',
    detail:
      'Consultation, recommendations and follow-up, all on one record.',
  },
]

const STANDARDS = [
  {
    name: 'Verified professionals',
    detail:
      'Qualifications, insurance, agreements and scope are checked before ' +
      'anyone works on an NI case.',
  },
  {
    name: 'One accountable lead',
    detail:
      'Every case has one qualified Lead practitioner who owns your plan and ' +
      'signs it off.',
  },
  {
    name: 'Supervised support',
    detail:
      'Trainees may help with administration only. Clinical decisions stay ' +
      'with your practitioner.',
  },
  {
    name: 'Need-to-know access',
    detail:
      'Clinical information is seen only by people authorised to support your ' +
      'care, within your consent and their role.',
  },
  {
    name: 'Alongside your GP',
    detail:
      'NI Care complements NHS care, and is not a substitute for medical ' +
      'diagnosis, treatment or emergency services.',
  },
  {
    name: 'Qualified practitioners',
    detail:
      'Your care is planned and delivered by qualified practitioners who know ' +
      'your history and stay with you between appointments.',
  },
]

export default function NiCarePage() {
  return (
    <div className="bg-surface-base">
      {/* ── Opening ───────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 pb-12 pt-16 sm:pt-20">
        <p className="inline-flex items-center rounded-full border border-border-default bg-surface-raised px-3 py-1 text-xs uppercase tracking-wide text-text-muted">
          Opening in phases · Coming soon
        </p>
        <h1 className="mt-6 max-w-3xl font-display text-4xl leading-tight text-text-primary sm:text-5xl">
          Care that comes together around you.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-text-secondary">
          NI&nbsp;Care is a coordinated, multidisciplinary health service. You
          don&rsquo;t search for practitioners or repeat your story. You ask
          once, and we bring the right professional expertise to you.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/membership/interest?purpose=ni_care"
            className="rounded-xl bg-brand-default px-5 py-3 text-sm font-semibold text-text-inverted transition-colors hover:bg-brand-hover"
          >
            Request NI&nbsp;Care
          </Link>
          <Link
            href="#prices"
            className="rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-muted"
          >
            Member prices
          </Link>
        </div>
        <p className="mt-4 text-sm text-text-muted">
          Open to everyone. Members pay the member price.
        </p>
      </section>

      {/* ── How it works ──────────────────────────────────────────────────── */}
      <section className="border-t border-border-muted bg-surface-raised">
        <div className="mx-auto max-w-5xl px-6 py-16">
          <p className="text-xs uppercase tracking-widest text-text-muted">
            How it works
          </p>
          <h2 className="mt-3 font-display text-3xl text-text-primary">
            Five steps, one accountable practitioner.
          </h2>

          <ol className="mt-10 space-y-8">
            {STEPS.map((s) => (
              <li key={s.n} className="flex gap-5">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border-strong font-display text-lg text-text-brand"
                >
                  {s.n}
                </span>
                <div>
                  <h3 className="font-semibold text-text-primary">{s.name}</h3>
                  <p className="mt-1 max-w-2xl text-text-secondary">{s.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Standards ─────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 py-16">
        <h2 className="font-display text-3xl text-text-primary">
          The standards behind every case
        </h2>
        <dl className="mt-10 grid gap-8 sm:grid-cols-2">
          {STANDARDS.map((s) => (
            <div key={s.name}>
              <dt className="font-semibold text-text-primary">{s.name}</dt>
              <dd className="mt-1 text-text-secondary">{s.detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── Prices ────────────────────────────────────────────────────────── */}
      <section
        id="prices"
        className="border-t border-border-muted bg-surface-raised scroll-mt-20"
      >
        <div className="mx-auto max-w-5xl px-6 py-16">
          <p className="text-xs uppercase tracking-widest text-text-muted">
            Prices
          </p>
          <h2 className="mt-3 font-display text-3xl text-text-primary">
            Open to everyone. Members pay less.
          </h2>
          <p className="mt-4 max-w-3xl text-text-secondary">
            NI&nbsp;Care is open to members and non-members. Each service is paid
            for separately; members pay the member price. Tests, lab work and
            supplements are always priced separately, and you see the cost first.
          </p>

          <div className="mt-6">
            <CarePriceTable />
          </div>

          <p className="mt-4 max-w-3xl text-sm text-text-muted">
            {WORKING_PRICES_NOTE}
          </p>
        </div>
      </section>

      {/* ── Subsidised care ───────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 py-16">
        <div className="rounded-2xl border border-border-default bg-surface-raised p-8">
          <h2 className="font-display text-2xl text-text-primary">
            Experiencing financial hardship?
          </h2>
          <p className="mt-3 max-w-2xl text-text-secondary">
            As NI&nbsp;Care opens, subsidised consultations will be funded through
            membership. Register your interest and we&rsquo;ll speak with you
            privately. We take you at your word.
          </p>
          <Link
            href="/membership/interest?purpose=subsidised_care"
            className="mt-6 inline-flex rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-muted"
          >
            Register interest in subsidised care
          </Link>
        </div>
      </section>

      {/* ── Safety ────────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 pb-20">
        <p className="max-w-3xl text-sm text-text-muted">
          NI&nbsp;Care is not an emergency service. Call 999 in an emergency. For
          urgent advice that isn&rsquo;t an emergency, contact NHS&nbsp;111.
        </p>
      </section>
    </div>
  )
}
