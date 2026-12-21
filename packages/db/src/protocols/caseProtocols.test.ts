// The pure parts of caseProtocols: which version the workspace opens on, and
// the mapping from the case-team view to the shape the signing guard reads.
//
// The mapping is the one worth testing hardest. The guard treats a membership
// as visible when assignment.status === 'assigned', and the case-team view
// expresses the same fact as `active`. Get that backwards, or default it to
// 'assigned', and a practitioner whose role ended keeps signing authority.

import { describe, it, expect } from 'vitest'
import { selectOpeningVersion, toSigningMemberships } from './caseProtocols'
import { isMembershipVisible } from '../intakeV2'
import type { ProtocolVersionRef } from './versionItems'

const v = (
  version: number, signed_at: string | null, supersedes: string | null = null,
): ProtocolVersionRef => ({
  id: `p${version}`, version, signed_at, signed_by: signed_at ? 'prac' : null, supersedes,
})

describe('selectOpeningVersion', () => {
  it('is null when the case has no Protocol at all', () => {
    expect(selectOpeningVersion([])).toBeNull()
  })

  it('opens on the only version when there is one', () => {
    expect(selectOpeningVersion([v(1, null)])?.version).toBe(1)
  })

  it('prefers an unsigned draft, because that is where the work is', () => {
    const chosen = selectOpeningVersion([v(1, '2026-12-01T00:00:00Z'), v(2, null)])
    expect(chosen?.version).toBe(2)
    expect(chosen?.signed_at).toBeNull()
  })

  it('prefers the draft even when it is not the highest-numbered row first seen', () => {
    // Deliberately out of order: selection must not depend on array order.
    const chosen = selectOpeningVersion([v(2, null), v(3, '2026-12-02T00:00:00Z'), v(1, '2026-12-01T00:00:00Z')])
    expect(chosen?.version).toBe(2)
  })

  it('falls back to the newest signed version when nothing is in draft', () => {
    const chosen = selectOpeningVersion([
      v(1, '2026-12-01T00:00:00Z'), v(3, '2026-12-03T00:00:00Z'), v(2, '2026-12-02T00:00:00Z'),
    ])
    expect(chosen?.version).toBe(3)
  })

  it('picks the highest-numbered draft when somehow there are two', () => {
    expect(selectOpeningVersion([v(2, null), v(4, null)])?.version).toBe(4)
  })
})

describe('toSigningMemberships', () => {
  const row = (practitionerId: string, teamRole: 'lead' | 'care_team' | 'student', active: boolean) =>
    ({ practitionerId, displayName: 'Someone', teamRole, active })

  it('an active role maps to an assignment the guard can see', () => {
    const [m] = toSigningMemberships([row('a', 'lead', true)])
    expect(m.assignment.status).toBe('assigned')
    expect(isMembershipVisible(m)).toBe(true)
  })

  it('an ENDED role maps to one the guard cannot see', () => {
    const [m] = toSigningMemberships([row('a', 'lead', false)])
    expect(m.assignment.status).toBe('ended')
    // The whole point: a finished role must not carry signing authority.
    expect(isMembershipVisible(m)).toBe(false)
  })

  it('carries the practitioner id and team role through unchanged', () => {
    const [m] = toSigningMemberships([row('prac-1', 'student', true)])
    expect(m.practitionerId).toBe('prac-1')
    expect(m.teamRole).toBe('student')
  })

  it('maps every row, and keeps active and ended apart in one team', () => {
    const out = toSigningMemberships([
      row('a', 'lead', true), row('b', 'care_team', false), row('c', 'student', true),
    ])
    expect(out).toHaveLength(3)
    expect(out.filter(isMembershipVisible).map((m) => m.practitionerId)).toEqual(['a', 'c'])
  })

  it('does not invent client approval — it is not this mapping\'s to assert', () => {
    // canAccessHealthProfile requires approval; defaulting it to 'approved'
    // here would hand out record access the client never granted.
    const [m] = toSigningMemberships([row('a', 'lead', true)])
    expect(m.clientApproval.status).toBe('pending')
  })

  it('an empty team maps to an empty list rather than throwing', () => {
    expect(toSigningMemberships([])).toEqual([])
  })
})
