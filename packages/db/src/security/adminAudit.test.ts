import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { recordAdminAction, auditorFor, ADMIN_AUDIT_NOTE } from './adminAudit'

const authed = (userId: string | null, error: unknown = null) => ({
  auth: { getUser: vi.fn().mockResolvedValue({ data: { user: userId ? { id: userId } : null }, error }) },
})

const writer = (role: string | null, insertError: unknown = null, profileError: unknown = null) => {
  const insert = vi.fn().mockResolvedValue({ error: insertError })
  const client = {
    from: vi.fn((table: string) => {
      if (table === 'audit_logs') return { insert }
      return {
        select: () => ({ eq: () => ({ single: () => Promise.resolve({
          data: role ? { role } : null, error: profileError,
        }) }) }),
      }
    }),
    _insert: insert,
  }
  return client
}

describe('attribution is derived, never supplied', () => {
  it('writes the actor from the authenticated session', async () => {
    const w = writer('admin')
    const out = await recordAdminAction(authed('u-1'), w, { action: 'practitioner.activated' })
    expect(out).toEqual({ recorded: true, actorId: 'u-1' })
    expect(w._insert).toHaveBeenCalledWith(expect.objectContaining({ actor_id: 'u-1', actor_role: 'admin' }))
  })

  it('has no parameter through which an actor id could arrive', () => {
    const src = readFileSync(new URL('./adminAudit.ts', import.meta.url), 'utf8')
    // The risk is an INPUT. actorId on the RETURN type is an output and fine,
    // so look at the record interface and the insert, not the whole file.
    const record = src.slice(src.indexOf('interface AdminActionRecord'), src.indexOf('export type AuditOutcome'))
    expect(record).not.toMatch(/actor/i)
    expect(src).not.toMatch(/actor_id:\s*record\./)
    expect(src).not.toMatch(/actor_id:\s*(args|opts|params)\./)
    expect(src).toMatch(/actor_id: user\.id/)
  })

  it('refuses when there is no session', async () => {
    const out = await recordAdminAction(authed(null), writer('admin'), { action: 'x' })
    expect(out).toEqual({ recorded: false, reason: expect.stringContaining('No authenticated session') })
  })

  it('refuses when the session belongs to a non-administrator', async () => {
    const w = writer('practitioner')
    const out = await recordAdminAction(authed('u-2'), w, { action: 'x' })
    expect(out.recorded).toBe(false)
    expect(w._insert).not.toHaveBeenCalled()
  })

  it('names the role it found, so the refusal is diagnosable', async () => {
    const out = await recordAdminAction(authed('u-2'), writer('member'), { action: 'x' })
    expect(out.recorded === false && out.reason).toContain('role: member')
  })

  it('refuses when the role cannot be read — unreadable is not admin', async () => {
    const out = await recordAdminAction(authed('u-3'), writer(null, null, { message: 'timeout' }), { action: 'x' })
    expect(out.recorded).toBe(false)
    expect(out.recorded === false && out.reason).toContain('timeout')
  })

  it('refuses an auth error rather than treating it as absence', async () => {
    const out = await recordAdminAction(authed('u-4', { message: 'bad jwt' }), writer('admin'), { action: 'x' })
    expect(out.recorded).toBe(false)
  })
})

describe('the row itself', () => {
  it('carries the resource and metadata it was given', async () => {
    const w = writer('admin')
    await recordAdminAction(authed('u-1'), w, {
      action: 'practitioner.paused', resourceType: 'practitioner', resourceId: 'p-9',
      metadata: { reason: 'DBS lapsed' },
    })
    expect(w._insert).toHaveBeenCalledWith(expect.objectContaining({
      action: 'practitioner.paused', resource_type: 'practitioner', resource_id: 'p-9',
      metadata: { reason: 'DBS lapsed' },
    }))
  })

  it('defaults metadata to an object, never null', async () => {
    const w = writer('admin')
    await recordAdminAction(authed('u-1'), w, { action: 'x' })
    expect(w._insert).toHaveBeenCalledWith(expect.objectContaining({ metadata: {} }))
  })

  it('reports a refused insert instead of claiming success', async () => {
    const out = await recordAdminAction(authed('u-1'), writer('admin', { message: 'denied' }), { action: 'x' })
    expect(out).toEqual({ recorded: false, reason: expect.stringContaining('denied') })
  })

  it('returns rather than throws, so a completed mutation is not rolled back', async () => {
    await expect(recordAdminAction(authed(null), writer('admin'), { action: 'x' })).resolves.toBeDefined()
  })
})

describe('auditorFor binds one session', () => {
  it('records without the caller naming an actor', async () => {
    const w = writer('admin')
    const audit = auditorFor(authed('u-7'), w)
    expect(await audit({ action: 'review_pack.generated' })).toEqual({ recorded: true, actorId: 'u-7' })
  })

  it('documents why the service role is involved at all', () => {
    expect(ADMIN_AUDIT_NOTE.serviceRole).toContain('chooses nothing about who')
  })
})
