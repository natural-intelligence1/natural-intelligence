'use client'

/*
 * Register interest — the form.
 *
 * Collects a first name and one way to reply. Nothing else, because migration
 * 0083's table has nowhere to put anything else and W4 forbids asking for
 * health histories, symptoms, documents or hardship narratives at a public
 * entry point.
 *
 * The subsidised-care route is the one to be most careful with: choosing it
 * discloses financial hardship by itself, which is why there is no box to
 * explain circumstances in and why the copy says we take the person at their
 * word. Nothing here is sent to an analytics or advertising provider.
 *
 * Marketing is a separate, unticked question. Registering interest is not
 * consent to be marketed at, and the acknowledgement claims only what actually
 * happened: a note was recorded and a person will reply.
 */

import { useState } from 'react'
import Link from 'next/link'
import { postJson } from '@/lib/postJson'

export type InterestPurpose =
  | 'membership'
  | 'ni_care'
  | 'subsidised_care'
  | 'practitioner_recruitment'

const FIELD =
  'w-full rounded-xl border border-border-default bg-surface-base px-4 py-3 text-text-primary ' +
  'placeholder:text-text-muted focus:border-brand-default focus:outline-none focus:ring-2 ' +
  'focus:ring-brand-default/30'

export function InterestForm({
  purpose,
  source,
}: {
  purpose: InterestPurpose
  source?: string
}) {
  const [firstName, setFirstName] = useState('')
  const [email,     setEmail]     = useState('')
  const [phone,     setPhone]     = useState('')
  const [marketing, setMarketing] = useState(false)
  const [state,     setState]     = useState<'idle' | 'sending' | 'done'>('idle')
  const [error,     setError]     = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setState('sending')
    try {
      // postJson, not a bare res.ok check. fetch() follows redirects, so a
      // middleware redirect to the sign-in page arrives as a 200 carrying an
      // HTML page and res.ok is true — which is exactly how the public
      // support form came to show a confirmation panel for enquiries that
      // were never written. Success here means the route's own { ok: true }.
      const result = await postJson('/api/interest', {
        purpose,
        first_name: firstName,
        email: email.trim() === '' ? undefined : email,
        phone: phone.trim() === '' ? undefined : phone,
        source: source ?? `web:${purpose}`,
        marketing_opt_in: marketing,
      }, 'Something went wrong. Please try again.')
      if (!result.ok) {
        setError(result.error)
        setState('idle')
        return
      }
      setState('done')
    } catch {
      setError('We could not reach the server. Please try again.')
      setState('idle')
    }
  }

  if (state === 'done') {
    return (
      <div
        className="mt-10 rounded-2xl border border-border-default bg-surface-raised p-8"
        role="status"
        aria-live="polite"
      >
        <h2 className="font-semibold text-text-primary">Thank you — that is recorded.</h2>
        <p className="mt-3 text-text-secondary">
          We have your name and how to reach you, and someone at NI will be in
          touch when this opens. You have not been charged, you have not been
          signed up to anything, and nobody has booked you in for care.
        </p>
        <p className="mt-4 text-text-secondary">
          If you would like something you can use today, a free account costs
          nothing and opens the workshops and the library.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl bg-brand-default px-5 py-3 text-sm font-semibold text-text-inverted transition-colors hover:bg-brand-hover"
          >
            Create a free account
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-muted"
          >
            Back to the homepage
          </Link>
        </div>
      </div>
    )
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="mt-10 rounded-2xl border border-border-default bg-surface-raised p-8"
    >
      <h2 className="font-semibold text-text-primary">Register your interest</h2>
      <p className="mt-2 text-sm text-text-secondary">
        A first name and one way to reach you. That is all we ask for.
      </p>

      <div className="mt-6 space-y-5">
        <div>
          <label htmlFor="interest-first-name" className="block text-sm font-medium text-text-primary">
            First name
          </label>
          <input
            id="interest-first-name"
            name="first_name"
            type="text"
            autoComplete="given-name"
            required
            maxLength={80}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className={`mt-2 ${FIELD}`}
          />
        </div>

        <div>
          <label htmlFor="interest-email" className="block text-sm font-medium text-text-primary">
            Email address
          </label>
          <input
            id="interest-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={320}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`mt-2 ${FIELD}`}
          />
        </div>

        <div>
          <label htmlFor="interest-phone" className="block text-sm font-medium text-text-primary">
            Phone number <span className="font-regular text-text-muted">(if you would rather we called)</span>
          </label>
          <input
            id="interest-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={32}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={`mt-2 ${FIELD}`}
          />
          <p className="mt-2 text-sm text-text-muted">
            Give us either one — whichever you prefer.
          </p>
        </div>

        {/* Marketing is its own question, and it starts unticked. Registering
            interest is not consent to be marketed at. */}
        <div className="flex items-start gap-3 rounded-xl border border-border-default bg-surface-base p-4">
          <input
            id="interest-marketing"
            name="marketing_opt_in"
            type="checkbox"
            checked={marketing}
            onChange={(e) => setMarketing(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-border-strong text-brand-default focus:ring-brand-default"
          />
          <label htmlFor="interest-marketing" className="text-sm text-text-secondary">
            I am happy to hear from NI about workshops, health education and
            news. You can stop this at any time, and we will write to you about
            what you registered for whether or not you tick this.
          </label>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={state === 'sending'}
        className="mt-6 w-full rounded-xl bg-brand-default px-5 py-3 text-sm font-semibold text-text-inverted transition-colors hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
      >
        {state === 'sending' ? 'Sending…' : 'Register interest'}
      </button>

      {/* The notice belongs at the point of collection, not only in a policy
          nobody opens. Purposes and lawful basis, in the plainest words. */}
      <p className="mt-6 text-sm text-text-muted">
        Natural Intelligence Limited will hold your name and contact details so
        that a person can reply to you about this, and for no other purpose. We
        keep them while we are following your enquiry up and then remove them.
        We will not sell them, and we do not send what you type here to
        analytics or advertising services. You can ask us to show you what we
        hold or to delete it at any time — see our{' '}
        <Link href="/legal/privacy" className="underline hover:text-text-secondary">
          privacy notice
        </Link>
        .
      </p>
    </form>
  )
}
