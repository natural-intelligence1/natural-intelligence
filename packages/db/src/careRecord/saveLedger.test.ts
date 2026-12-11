import { describe, it, expect } from 'vitest'
import {
  newSaveLedger, beginSave, saveSucceeded, saveFailed,
  unsavedKeys, failedKeys, isSaved, allSaved,
  completionReadiness, summariseSaveLedger,
  answerKey, safetyKey, observationKey, transitionKey,
  SAVE_LEDGER_NOTE,
} from './saveLedger'

const K = answerKey('v2.sleep.hours')

describe('a write is not a record until the database says so', () => {
  it('starts with nothing outstanding and nothing claimed', () => {
    const l = newSaveLedger()
    expect(allSaved(l)).toBe(true)
    expect(summariseSaveLedger(l)).toBe('Nothing captured yet in this session.')
    // Vacuously ready, which is correct: there is nothing to lose.
    expect(completionReadiness(l).ready).toBe(true)
  })

  it('an in-flight write is NOT saved', () => {
    const l = beginSave(newSaveLedger(), K)
    expect(isSaved(l, K)).toBe(false)
    expect(unsavedKeys(l)).toEqual([K])
    expect(allSaved(l)).toBe(false)
  })

  it('becomes saved only on acknowledgement', () => {
    const l = saveSucceeded(beginSave(newSaveLedger(), K), K)
    expect(isSaved(l, K)).toBe(true)
    expect(allSaved(l)).toBe(true)
  })

  it('a failure is recorded with the database\'s own words', () => {
    const l = saveFailed(beginSave(newSaveLedger(), K), K,
      'new row violates row-level security policy')
    expect(failedKeys(l)).toEqual([K])
    expect(l.entries[K].error).toContain('row-level security')
  })
})

describe('nothing is silently claimed, and nothing silently dropped', () => {
  it('records save status only — never the answer itself', () => {
    const l = saveFailed(beginSave(newSaveLedger(), K), K, 'refused')
    const serialised = JSON.stringify(l)
    // If an answer's VALUE were in here, this would be a second copy of the
    // clinical record, and the two could disagree.
    expect(serialised).not.toContain('6-7')
    expect(Object.keys(l.entries[K]).sort()).toEqual(['attempts', 'error', 'state'])
    expect(SAVE_LEDGER_NOTE.holdsClinicalContent).toBe(false)
    expect(SAVE_LEDGER_NOTE.usesLocalStorage).toBe(false)
    expect(SAVE_LEDGER_NOTE.authoritative).toBe(false)
  })

  it('does not withdraw a failed answer, because that would be the data loss', () => {
    // The ledger marks it unsaved. It has no power to remove it from view,
    // and that is deliberate — see the module header.
    expect(SAVE_LEDGER_NOTE.withdrawsFailedAnswers).toBe(false)
  })

  it('counts attempts, so a retry loop is visible rather than silent', () => {
    let l = beginSave(newSaveLedger(), K)
    l = saveFailed(l, K, 'refused')
    l = beginSave(l, K)
    l = saveFailed(l, K, 'refused again')
    expect(l.entries[K].attempts).toBe(2)
    expect(l.entries[K].error).toBe('refused again')
  })

  it('a resolved failure stops being shown as a failure', () => {
    let l = saveFailed(beginSave(newSaveLedger(), K), K, 'transient')
    l = saveSucceeded(beginSave(l, K), K)
    expect(l.entries[K].error).toBeUndefined()
    expect(failedKeys(l)).toEqual([])
    // The attempt count survives: it is true, and it is not a complaint.
    expect(l.entries[K].attempts).toBe(2)
  })

  it('a second edit of one question supersedes it rather than queueing twice', () => {
    let l = beginSave(newSaveLedger(), K)
    l = beginSave(l, K)
    expect(Object.keys(l.entries)).toHaveLength(1)
  })

  it('observations each get their own slot, because they accumulate', () => {
    let l = beginSave(newSaveLedger(), observationKey('a'))
    l = beginSave(l, observationKey('b'))
    expect(unsavedKeys(l)).toHaveLength(2)
  })
})

describe('a record cannot be handed on while a write is outstanding', () => {
  it('refuses completion with a failure, and says why in clinical terms', () => {
    const l = saveFailed(beginSave(newSaveLedger(), K), K, 'refused')
    const r = completionReadiness(l)
    expect(r.ready).toBe(false)
    expect(r.failed).toBe(1)
    expect(r.reason).toContain('not been saved')
    // The consequence, not just the status: this is what makes it a clinical
    // statement rather than a spinner.
    expect(r.reason).toContain('will not be the one you can see')
  })

  it('pluralises honestly', () => {
    let l = saveFailed(beginSave(newSaveLedger(), K), K, 'x')
    l = saveFailed(beginSave(l, safetyKey(7)), safetyKey(7), 'y')
    expect(completionReadiness(l).reason).toContain('2 entries')
  })

  it('also refuses while a save is merely IN FLIGHT', () => {
    // Stricter than "no failures" on purpose. A write in flight is not yet a
    // record, and signing one would put a name to content the database does
    // not hold.
    const l = beginSave(newSaveLedger(), K)
    const r = completionReadiness(l)
    expect(r.ready).toBe(false)
    expect(r.saving).toBe(1)
    expect(r.reason).toContain('clear by itself')
  })

  it('allows completion once everything is acknowledged', () => {
    let l = saveSucceeded(beginSave(newSaveLedger(), K), K)
    l = saveSucceeded(beginSave(l, safetyKey(7)), safetyKey(7))
    l = saveSucceeded(beginSave(l, transitionKey()), transitionKey())
    const r = completionReadiness(l)
    expect(r.ready).toBe(true)
    expect(r.reason).toBeNull()
  })

  it('a failure anywhere blocks completion, not just a failure in answers', () => {
    const l = saveFailed(beginSave(newSaveLedger(), safetyKey(1)), safetyKey(1), 'refused')
    expect(completionReadiness(l).ready).toBe(false)
  })
})

describe('the one-line summary is honest in every state', () => {
  it('reports failures with reassurance that nothing was discarded', () => {
    let l = saveSucceeded(beginSave(newSaveLedger(), K), K)
    l = saveFailed(beginSave(l, safetyKey(7)), safetyKey(7), 'refused')
    const s = summariseSaveLedger(l)
    expect(s).toContain('1 of 2 not saved')
    expect(s).toContain('nothing has been discarded')
  })

  it('reports in-flight saves without claiming them', () => {
    const l = beginSave(newSaveLedger(), K)
    expect(summariseSaveLedger(l)).toBe('Saving 1 of 1…')
  })

  it('claims success only when everything is acknowledged', () => {
    const l = saveSucceeded(beginSave(newSaveLedger(), K), K)
    expect(summariseSaveLedger(l)).toBe('All 1 saved to the case record.')
  })

  it('never says "saved" while anything is outstanding', () => {
    for (const l of [
      beginSave(newSaveLedger(), K),
      saveFailed(beginSave(newSaveLedger(), K), K, 'x'),
    ]) {
      expect(summariseSaveLedger(l)).not.toMatch(/^All \d+ saved/)
    }
  })
})
