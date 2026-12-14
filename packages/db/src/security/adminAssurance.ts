// ─── packages/db/src/security/adminAssurance.ts ──────────────────────────────
// Second-factor assurance for administrators, built recovery-first.
//
// THE PROBLEM THIS IS SHAPED AROUND. NI has ONE administrator. Measured in
// Production: 0 MFA factors enrolled, 0 verified, 1 admin account, and the
// admin layout gates on `profile.role !== 'admin'` and nothing else.
//
// Enforcing a second factor today, with one administrator and one device,
// means a lost phone locks the only administrator out of a system holding
// health records — and the only way back in is the service role, which is the
// bypass the requirement exists to close. A security control that produces an
// outage gets a permanent exception, and the exception is worse than the gap.
//
// SO THE GATE REFUSES TO ENFORCE UNTIL RECOVERY EXISTS. Turning
// ADMIN_MFA_ENFORCED on with fewer than two VERIFIED factors does not lock
// anybody out: it returns `recovery_not_established` and the layout lets the
// session through while saying so, loudly. Two factors on two devices is the
// recovery path, and it needs no new mechanism, no recovery codes to leak and
// no break-glass route through the application.
//
// This is not a bypass. A bypass is a way past the control. This is the
// control declining to arm itself while arming it would be unsafe, and saying
// so in the open where an administrator can act on it. The moment a second
// factor is verified, enforcement begins on the next request.
//
// WHAT REMOVES A FACTOR. Supabase's own dashboard, which the Founder controls
// and which is outside this application entirely. Nothing in apps/ or
// packages/ unenrols a factor, and nothing should: an application-level
// "remove my second factor" endpoint reachable from a session that only
// cleared one factor is precisely the bypass.

/** Default OFF, exact 'true' — the same semantics as every other NI switch. */
export function isAdminMfaEnforced(): boolean {
  return process.env.ADMIN_MFA_ENFORCED === 'true'
}

/**
 * How many verified factors an account needs before the gate will arm.
 *
 * TWO, not one. One factor is authentication; two is authentication plus a way
 * back in. With a single administrator the second is what makes the first safe
 * to require.
 */
export const FACTORS_REQUIRED_FOR_RECOVERY = 2

export const ASSURANCE_VERDICTS = [
  'not_enforced',
  'recovery_not_established',
  'step_up_required',
  'satisfied',
] as const
export type AssuranceVerdictKind = (typeof ASSURANCE_VERDICTS)[number]

export interface AssuranceVerdict {
  kind: AssuranceVerdictKind
  /** May this request proceed? */
  allow: boolean
  /** Shown to the administrator. Never a dead end without a next step. */
  message: string
  verifiedFactors: number
  currentLevel: string | null
}

export interface AssuranceFacts {
  /** From supabase.auth.mfa.getAuthenticatorAssuranceLevel(). */
  currentLevel: string | null
  nextLevel: string | null
  /** From supabase.auth.mfa.listFactors() — VERIFIED only. */
  verifiedFactors: number
  /** True when either call failed. A failure is not a pass. */
  unreadable: boolean
}

/**
 * The verdict, as a pure function of the facts, so it is testable without a
 * provider.
 *
 * An UNREADABLE assurance state does not pass. If the gate cannot establish
 * whether a second factor was used, it must not conclude that one was — the
 * same rule the testing-mode banner learned: a failed read is UNKNOWN, never
 * OFF. But it also must not lock the only administrator out on a transient
 * provider error, so it allows the request and says plainly that the assurance
 * level could not be established.
 */
export function assuranceVerdict(facts: AssuranceFacts, enforced: boolean): AssuranceVerdict {
  const base = { verifiedFactors: facts.verifiedFactors, currentLevel: facts.currentLevel }

  if (!enforced) {
    return {
      ...base,
      kind: 'not_enforced',
      allow: true,
      message: facts.verifiedFactors < FACTORS_REQUIRED_FOR_RECOVERY
        ? `Second-factor authentication is NOT enforced, and this account has ${facts.verifiedFactors} of `
          + `${FACTORS_REQUIRED_FOR_RECOVERY} verified factor(s). Genuine health records must not be `
          + 'introduced until it is enforced.'
        : 'Second-factor authentication is not enforced, though this account is ready for it.',
    }
  }

  if (facts.unreadable) {
    return {
      ...base,
      kind: 'recovery_not_established',
      allow: true,
      message: 'The authentication assurance level of this session COULD NOT BE ESTABLISHED. '
        + 'Do not treat this session as second-factor protected. If this persists, it is a fault, not a pass.',
    }
  }

  if (facts.verifiedFactors < FACTORS_REQUIRED_FOR_RECOVERY) {
    return {
      ...base,
      kind: 'recovery_not_established',
      allow: true,
      message: `Second-factor authentication is switched ON but will not be enforced yet: this account has `
        + `${facts.verifiedFactors} verified factor(s) and needs ${FACTORS_REQUIRED_FOR_RECOVERY}. `
        + 'Enforcing it now would lock the only administrator out on a lost device, and the only way back '
        + 'in would be the service role. Enrol a second factor on a second device and enforcement begins '
        + 'on the next request.',
    }
  }

  if (facts.currentLevel === 'aal2') {
    return { ...base, kind: 'satisfied', allow: true, message: 'Second factor verified for this session.' }
  }

  return {
    ...base,
    kind: 'step_up_required',
    allow: false,
    message: 'This session has not presented a second factor. Verify one to continue.',
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AuthLike = {
  mfa: {
    getAuthenticatorAssuranceLevel: () => Promise<{
      data: { currentLevel: string | null; nextLevel: string | null } | null
      error: unknown
    }>
    listFactors: () => Promise<{
      data: { all?: { status: string }[] } | null
      error: unknown
    }>
  }
}

/**
 * Reads the two facts from the provider. Both failures are reported as
 * `unreadable` rather than as zero factors at aal1, because "we could not ask"
 * and "the answer is no" are different, and only one of them is a fault.
 */
export async function readAssuranceFacts(auth: AuthLike): Promise<AssuranceFacts> {
  const [levelRes, factorRes] = await Promise.allSettled([
    auth.mfa.getAuthenticatorAssuranceLevel(),
    auth.mfa.listFactors(),
  ])

  const level = levelRes.status === 'fulfilled' && !levelRes.value.error ? levelRes.value.data : null
  const factors = factorRes.status === 'fulfilled' && !factorRes.value.error ? factorRes.value.data : null

  return {
    currentLevel: level?.currentLevel ?? null,
    nextLevel: level?.nextLevel ?? null,
    verifiedFactors: (factors?.all ?? []).filter((f) => f.status === 'verified').length,
    unreadable: level === null || factors === null,
  }
}

export const ADMIN_ASSURANCE_NOTE = {
  flag: 'ADMIN_MFA_ENFORCED, default OFF, exact "true"',
  recoveryFirst: `the gate will not arm below ${FACTORS_REQUIRED_FOR_RECOVERY} verified factors`,
  why: 'NI has one administrator. Arming it on one device means a lost phone locks the only '
    + 'administrator out of a system holding health records, and the only way back in is the '
    + 'service role — the bypass the requirement exists to close.',
  notABypass: 'A bypass is a way past the control. This is the control declining to arm itself '
    + 'while arming it would be unsafe, and saying so where an administrator can act on it.',
  unenrolment: 'Nothing in this repository removes a factor. That happens in the provider’s own '
    + 'dashboard, outside the application.',
  failedRead: 'An unreadable assurance level is reported as unestablished, never as verified.',
} as const

// ─── Genuine-data operations fail CLOSED ─────────────────────────────────────
//
// A CORRECTION TO THE DESIGN ABOVE. The verdict function lets a request
// through when recovery is not established, so that arming the flag cannot
// lock the only administrator out. For ORDINARY administrative work that is
// the right trade. For operations touching GENUINE health records it is a
// permanent fail-open, and a permanent fail-open is not a security control:
// it is a gap with a banner over it.
//
// So the two questions are separated. `assuranceVerdict` governs whether an
// administrator may use the admin application at all. `genuineDataPermitted`
// governs whether genuine health records may be touched, and it refuses in
// EVERY state except the fully satisfied one — flag on, recovery established,
// this session at aal2. Unreadable refuses. Unknown refuses. Not-enforced
// refuses.
//
// Note what that means in practice: genuine data stays refused until the
// Founder enrols two factors AND the flag is on AND the current session has
// presented a factor. That is the intended order. Nothing here can be
// satisfied by configuration alone.

export const GENUINE_DATA_REFUSALS = [
  'mfa_not_enforced',
  'recovery_not_established',
  'factor_not_presented',
  'assurance_unreadable',
] as const
export type GenuineDataRefusal = (typeof GENUINE_DATA_REFUSALS)[number]

export type GenuineDataVerdict =
  | { permitted: true }
  | { permitted: false; refusal: GenuineDataRefusal; message: string }

/**
 * May this session touch genuine health records?
 *
 * Fail-closed by construction: the only `true` is the one explicit branch at
 * the end. Every other path, including an unreadable assurance level, returns
 * a refusal.
 */
export function genuineDataPermitted(facts: AssuranceFacts, enforced: boolean): GenuineDataVerdict {
  if (facts.unreadable) {
    return {
      permitted: false,
      refusal: 'assurance_unreadable',
      message: 'The authentication assurance level could not be established. Genuine health records '
        + 'are refused: an unreadable state is not a verified one.',
    }
  }
  if (!enforced) {
    return {
      permitted: false,
      refusal: 'mfa_not_enforced',
      message: 'Second-factor authentication is not enforced (ADMIN_MFA_ENFORCED is not "true"). '
        + 'Genuine health records are refused until it is.',
    }
  }
  if (facts.verifiedFactors < FACTORS_REQUIRED_FOR_RECOVERY) {
    return {
      permitted: false,
      refusal: 'recovery_not_established',
      message: `Second-factor authentication is enforced but recovery is not established `
        + `(${facts.verifiedFactors} of ${FACTORS_REQUIRED_FOR_RECOVERY} verified factors). `
        + 'Ordinary administrative work continues; genuine health records are refused. The '
        + 'enforcement gap must not become a way of reaching real records.',
    }
  }
  if (facts.currentLevel !== 'aal2') {
    return {
      permitted: false,
      refusal: 'factor_not_presented',
      message: 'This session has not presented a second factor. Genuine health records are refused.',
    }
  }
  return { permitted: true }
}

/**
 * Throws on refusal, for a server action that must not continue.
 *
 * Separate from the verdict so a page can render the reason while an action
 * refuses outright — and so the refusal is never a value a caller can ignore
 * by forgetting to check it.
 */
export async function assertGenuineDataPermitted(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  auth: { mfa: any }, enforced = isAdminMfaEnforced(),
): Promise<void> {
  const verdict = genuineDataPermitted(
    await readAssuranceFacts(auth as Parameters<typeof readAssuranceFacts>[0]),
    enforced,
  )
  if (!verdict.permitted) {
    throw new Error(`Refused — genuine health data (${verdict.refusal}): ${verdict.message}`)
  }
}

export const GENUINE_DATA_NOTE = {
  separation: 'assuranceVerdict governs using the admin app; genuineDataPermitted governs touching '
    + 'genuine health records. They are different questions and were being answered by one function.',
  failClosed: 'the only permitted:true is one explicit branch; unreadable, unknown and not-enforced '
    + 'all refuse',
  why: 'a permanent fail-open is not a security control — it is a gap with a banner over it',
  order: 'enrol two factors, then switch the flag on, then present a factor; nothing here is '
    + 'satisfied by configuration alone',
} as const
