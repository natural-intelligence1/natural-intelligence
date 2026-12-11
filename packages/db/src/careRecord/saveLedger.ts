// ─── saveLedger.ts ──────────────────────────────────────────────────────────
// WHETHER WHAT IS ON SCREEN IS ACTUALLY IN THE DATABASE.
//
// The Consultation Cockpit held every answer in React state and persisted
// nothing, and said so on screen. Now it persists — and the moment it does,
// a new way to be wrong appears: an answer that LOOKS recorded because it is
// in the interface, while the write that was meant to store it failed.
//
// That is worse than not persisting at all. A practitioner who can see their
// own unsaved work knows where they stand; one who cannot has been told a
// clinical record exists when it does not.
//
// So the rule here is: the interface may be optimistic about WHAT IT SHOWS,
// and must never be optimistic about WHAT IT CLAIMS IS SAVED. The two are
// tracked separately, and this module is the second one.
//
// ── WHY THE ANSWER IS NOT WITHDRAWN WHEN A SAVE FAILS ──────────────────────
//
// It would be tidier to roll the answer back out of view. It would also throw
// away something a client just said, which is the data loss the whole thing
// exists to prevent. So a failed answer stays visible, stays marked unsaved,
// and can be retried. Nothing is silently dropped and nothing is silently
// claimed.
//
// ── WHY THIS IS NOT A CACHE, AND NOTHING HERE IS THE RECORD ────────────────
//
// This holds save STATUS, never clinical content. There is no copy of an
// answer in it, nothing is written to localStorage, and losing all of it
// costs nothing but the knowledge of which writes were outstanding — after a
// refresh the page re-reads the database, which is the only record.

/** What the database has, for one addressable thing a practitioner changed. */
export type SaveState =
  /** Written and acknowledged. */
  | 'saved'
  /** In flight. Not yet a record. */
  | 'saving'
  /** The write was refused or failed. Visible, retryable, never hidden. */
  | 'failed'

export interface SaveEntry {
  state: SaveState
  /** The refusal in the words the database or the action used. */
  error?: string
  /** How many times this has been tried, so a retry loop is visible. */
  attempts: number
}

export interface SaveLedger {
  entries: Record<string, SaveEntry>
}

export const newSaveLedger = (): SaveLedger => ({ entries: {} })

/**
 * Keys are stable and addressable, because a failure has to be pointed AT
 * something on screen. A per-question key also means a second edit of the
 * same question supersedes the first rather than queueing twice.
 */
export const answerKey = (questionId: string) => `answer:${questionId}`
export const safetyKey = (item: number) => `safety:${item}`
/** Observations accumulate, so each needs its own key rather than one slot. */
export const observationKey = (localId: string) => `observation:${localId}`
export const transitionKey = () => 'transition'

export function beginSave(l: SaveLedger, key: string): SaveLedger {
  const prior = l.entries[key]
  return {
    entries: {
      ...l.entries,
      [key]: { state: 'saving', attempts: (prior?.attempts ?? 0) + 1 },
    },
  }
}

export function saveSucceeded(l: SaveLedger, key: string): SaveLedger {
  const prior = l.entries[key]
  return {
    entries: {
      ...l.entries,
      // The error is dropped, not kept alongside a success: a resolved
      // failure that stays on screen is its own kind of lie.
      [key]: { state: 'saved', attempts: prior?.attempts ?? 1 },
    },
  }
}

export function saveFailed(l: SaveLedger, key: string, error: string): SaveLedger {
  const prior = l.entries[key]
  return {
    entries: {
      ...l.entries,
      [key]: { state: 'failed', error, attempts: prior?.attempts ?? 1 },
    },
  }
}

/** Everything the database has NOT acknowledged. */
export function unsavedKeys(l: SaveLedger): string[] {
  return Object.entries(l.entries)
    .filter(([, e]) => e.state !== 'saved')
    .map(([k]) => k)
}

export function failedKeys(l: SaveLedger): string[] {
  return Object.entries(l.entries)
    .filter(([, e]) => e.state === 'failed')
    .map(([k]) => k)
}

export const isSaved = (l: SaveLedger, key: string): boolean =>
  l.entries[key]?.state === 'saved'

/** Nothing outstanding at all — the screen and the database agree. */
export const allSaved = (l: SaveLedger): boolean => unsavedKeys(l).length === 0

/**
 * May the record be handed on, submitted or signed right now?
 *
 * No, while any write is outstanding. Submitting a record whose answers never
 * landed would hand the Lead a record that is not the one the practitioner
 * saw — and signing one would put a professional's name to content the
 * database does not hold.
 *
 * This is deliberately stricter than "no failures": a save still in flight is
 * also not yet a record, and the handful of seconds it costs to wait is not
 * worth the ambiguity.
 */
export function completionReadiness(l: SaveLedger): {
  ready: boolean
  reason: string | null
  failed: number
  saving: number
} {
  const failed = failedKeys(l).length
  const saving = Object.values(l.entries).filter((e) => e.state === 'saving').length

  if (failed > 0) {
    return {
      ready: false,
      failed,
      saving,
      reason: failed === 1
        ? 'One entry has not been saved. Retry it before completing — otherwise '
          + 'the record you hand on will not be the one you can see.'
        : `${failed} entries have not been saved. Retry them before completing — `
          + 'otherwise the record you hand on will not be the one you can see.',
    }
  }
  if (saving > 0) {
    return {
      ready: false, failed, saving,
      reason: 'Still saving. This will clear by itself in a moment.',
    }
  }
  return { ready: true, reason: null, failed, saving }
}

/** One line for the practitioner, honest in all four states. */
export function summariseSaveLedger(l: SaveLedger): string {
  const total = Object.keys(l.entries).length
  if (total === 0) return 'Nothing captured yet in this session.'
  const failed = failedKeys(l).length
  const saving = Object.values(l.entries).filter((e) => e.state === 'saving').length
  if (failed > 0) {
    return `${failed} of ${total} not saved. They are still on screen and can be retried; `
      + 'nothing has been discarded.'
  }
  if (saving > 0) return `Saving ${saving} of ${total}…`
  return `All ${total} saved to the case record.`
}

export const SAVE_LEDGER_NOTE = {
  holdsClinicalContent: false,
  usesLocalStorage: false,
  /** The database is the record; this only tracks what it has acknowledged. */
  authoritative: false,
  withdrawsFailedAnswers: false,
} as const
