// ─── What an interest registration may contain ───────────────────────────────
//
// Pulled out of the route handler so the rules can actually be tested. A
// validation rule that only exists inside a request handler is a rule nobody
// has checked.
//
// Every limit here mirrors a CHECK constraint in migration 0083. They are kept
// in step on purpose: a value the database would reject should come back as a
// readable sentence, not as a constraint violation.

export const VALID_PURPOSES = [
  'membership',
  'ni_care',
  'subsidised_care',
  'practitioner_recruitment',
  'workshop',
] as const

export type Purpose = (typeof VALID_PURPOSES)[number]

export const MAX_FIRST_NAME = 80
export const MAX_EMAIL      = 320
export const MIN_PHONE      = 5
export const MAX_PHONE      = 32
export const MAX_SOURCE     = 120

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The only keys a client may send. Anything else is refused, not ignored. */
export const ALLOWED_KEYS = [
  'purpose', 'first_name', 'email', 'phone', 'source', 'marketing_opt_in',
] as const

export interface CleanRegistration {
  purpose: Purpose
  first_name: string
  email: string | null
  phone: string | null
  source: string | null
  marketing_opt_in: boolean
}

export type ValidationResult =
  | { ok: true;  value: CleanRegistration }
  | { ok: false; error: string }

/**
 * Validates and normalises a submitted registration.
 *
 * Refuses unknown keys outright. The table has no column for a symptom, a
 * history, a document or a hardship narrative, so over-collection could not be
 * persisted anyway — but a request carrying `symptoms` is either a bug or
 * someone probing, and both deserve a refusal rather than a silent drop.
 */
export function validateRegistration(body: unknown): ValidationResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body' }
  }

  const unexpected = Object.keys(body).filter(
    (k) => !(ALLOWED_KEYS as readonly string[]).includes(k),
  )
  if (unexpected.length > 0) {
    return {
      ok: false,
      error: `Unexpected field: ${unexpected[0]}. This form collects contact details only.`,
    }
  }

  const { purpose, first_name, email, phone, source, marketing_opt_in } =
    body as Record<string, unknown>

  if (typeof purpose !== 'string' || !(VALID_PURPOSES as readonly string[]).includes(purpose)) {
    return { ok: false, error: 'Unknown purpose' }
  }

  if (typeof first_name !== 'string' || first_name.trim().length === 0) {
    return { ok: false, error: 'Please tell us your first name' }
  }
  const firstName = first_name.trim()
  if (firstName.length > MAX_FIRST_NAME) {
    return { ok: false, error: `First name must be ${MAX_FIRST_NAME} characters or fewer` }
  }

  const emailValue = typeof email === 'string' ? email.trim() : ''
  const phoneValue = typeof phone === 'string' ? phone.trim() : ''

  if (emailValue === '' && phoneValue === '') {
    return {
      ok: false,
      error: 'Please give us an email address or a phone number so we can reply',
    }
  }
  if (emailValue !== '') {
    if (emailValue.length > MAX_EMAIL) {
      return { ok: false, error: 'Email address is too long' }
    }
    if (!EMAIL_RE.test(emailValue)) {
      return { ok: false, error: 'That email address does not look right' }
    }
  }
  if (phoneValue !== '' && (phoneValue.length < MIN_PHONE || phoneValue.length > MAX_PHONE)) {
    return { ok: false, error: 'That phone number does not look right' }
  }

  if (marketing_opt_in !== undefined && typeof marketing_opt_in !== 'boolean') {
    return { ok: false, error: 'Invalid marketing preference' }
  }

  return {
    ok: true,
    value: {
      purpose: purpose as Purpose,
      first_name: firstName,
      email: emailValue === '' ? null : emailValue,
      phone: phoneValue === '' ? null : phoneValue,
      source:
        typeof source === 'string' && source.trim() !== ''
          ? source.trim().slice(0, MAX_SOURCE)
          : null,
      // Defaults to false, and the form asks separately. Registering interest
      // enrols nobody in a marketing list.
      marketing_opt_in: marketing_opt_in === true,
    },
  }
}
