/*
 * Our impact — the page where the held claim is densest.
 *
 * The approved handover copy makes four promises here, and all four are held:
 * the headline percentage, the separate ledger, the annual published figure,
 * and the Impact Report line offering to show how the percentage was
 * calculated. Each renders through lib/heldCopy, so what reaches the page is
 * the unquantified substitute until the Founder releases the commitment — one
 * flag, five statements, no hunting through markup.
 *
 * None of them is a softer version of the others. A promise to keep a separate
 * ledger and publish a figure every year is the same promise made operational,
 * and publishing it would commit NI to an accounting treatment nobody has
 * settled.
 *
 * The one factual claim on the page — free workshops run, where, and from
 * when — is counted from the real curated registry by lib/workshopRecord.ts
 * rather than typed here, so the page cannot drift from the record.
 *
 * It is a separate, tested module because the first version of it was wrong in
 * a way that read perfectly well: it counted every entry with a date, and one
 * entry's date is the string 'Date TBC'. The page told the public NI had run
 * five workshops when it had run four. W2 forbids inventing workshop
 * statistics, and a miscount is an invention with a straight face.
 */
import type { Metadata } from 'next'
import Link from 'next/link'
import {
  WHERE_THE_FEE_GOES,
  SEPARATE_LEDGER,
  PUBLISHED_EVERY_YEAR,
  HOW_THE_FIGURE_WAS_CALCULATED,
  renderable,
} from '@/lib/heldCopy'
import { workshopRecord } from '@/lib/workshopRecord'

export const metadata: Metadata = {
  title: 'Our impact',
  description:
    "Good health shouldn't depend on what you can afford. Membership supports " +
    'subsidised consultations and free community health workshops.',
}

export default function ImpactPage() {
  const { held, since, place } = workshopRecord()

  return (
    <div className="bg-surface-base">
      {/* ── Opening ───────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 pb-12 pt-16 sm:pt-20">
        <p className="text-xs uppercase tracking-widest text-text-muted">
          Our impact
        </p>
        <h1 className="mt-4 max-w-3xl font-display text-4xl leading-tight text-text-primary sm:text-5xl">
          Good health shouldn&rsquo;t depend on what you can afford.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-text-secondary">
          {renderable(WHERE_THE_FEE_GOES)}
        </p>

        <Link
          href="/membership"
          className="mt-8 inline-flex rounded-xl bg-brand-default px-5 py-3 text-sm font-semibold text-text-inverted transition-colors hover:bg-brand-hover"
        >
          Become a member
        </Link>

        {/*
          The handover's visual puts a "100%" orb between the two destinations.
          The destinations are real and approved; the figure is not released, so
          the orb renders as what membership funds, without a number. W5 is
          explicit that no unapproved percentage claim may reach Production and
          that a data-held attribute is not sufficient protection.
        */}
        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {['Subsidised care', 'Free workshops'].map((destination) => (
            <div
              key={destination}
              className="rounded-2xl border border-border-default bg-surface-raised p-6"
            >
              <p className="text-xs uppercase tracking-widest text-text-muted">
                Funds
              </p>
              <p className="mt-2 font-display text-2xl text-text-primary">
                {destination}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Where we are now ──────────────────────────────────────────────── */}
      <section className="border-t border-border-muted bg-surface-raised">
        <div className="mx-auto max-w-5xl px-6 py-16">
          <p className="text-xs uppercase tracking-widest text-text-muted">
            Where we are now
          </p>
          <h2 className="mt-3 font-display text-3xl text-text-primary">
            We&rsquo;re at the beginning, and we&rsquo;ll show our working.
          </h2>
          <p className="mt-4 max-w-3xl text-text-secondary">
            {held > 0 ? (
              <>
                NI has run {held} free community health workshop
                {held === 1 ? '' : 's'}
                {place ? ` in ${place}` : ''}
                {since ? `, from ${since}` : ''}.{' '}
              </>
            ) : (
              <>NI&rsquo;s free community health workshops are getting under way.{' '}</>
            )}
            {renderable(PUBLISHED_EVERY_YEAR)}
          </p>
          <Link
            href="/workshops"
            className="mt-6 inline-flex text-sm font-semibold text-text-brand underline underline-offset-4"
          >
            See the workshops
          </Link>
        </div>
      </section>

      {/* ── How we keep the promise ───────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 py-16">
        <h2 className="font-display text-3xl text-text-primary">
          How we keep the promise
        </h2>
        <dl className="mt-10 grid gap-8 sm:grid-cols-3">
          <div>
            <dt className="font-semibold text-text-primary">A separate ledger</dt>
            <dd className="mt-1 text-text-secondary">{renderable(SEPARATE_LEDGER)}</dd>
          </div>
          <div>
            <dt className="font-semibold text-text-primary">Reported openly</dt>
            <dd className="mt-1 text-text-secondary">
              {renderable(HOW_THE_FIGURE_WAS_CALCULATED)}, and what the money went to.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-text-primary">
              Discreet and dignified
            </dt>
            <dd className="mt-1 text-text-secondary">
              Support is offered privately. No one has to prove anything publicly
              to be helped.
            </dd>
          </div>
        </dl>
      </section>

      {/* ── Subsidised care ───────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 pb-20">
        <div className="rounded-2xl border border-border-default bg-surface-raised p-8">
          <h2 className="font-display text-2xl text-text-primary">
            Experiencing financial hardship?
          </h2>
          <p className="mt-3 max-w-2xl text-text-secondary">
            Register your interest in subsidised care. We&rsquo;ll speak with you
            privately, and we take you at your word.
          </p>
          <Link
            href="/membership/interest?purpose=subsidised_care"
            className="mt-6 inline-flex rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-muted"
          >
            Register interest
          </Link>
        </div>
      </section>
    </div>
  )
}
