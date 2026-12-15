/*
 * The statutory disclosure.
 *
 * These are not tests of logic so much as a lock on four facts that were
 * recovered from the register and must not drift, plus proof that an
 * unconfirmed field is omitted rather than bracketed.
 */
import { describe, it, expect } from 'vitest'
import { NI_COMPANY, statutoryDisclosure, type CompanyDetails } from './companyDetails'

describe('the verified company record', () => {
  it('is company 12374971, the one whose previous name was Automatants', () => {
    expect(NI_COMPANY.companyNumber).toBe('12374971')
  })

  it('names the company exactly as the register spells it', () => {
    expect(NI_COMPANY.registeredName).toBe('Natural Intelligence Limited')
  })

  it('carries the registered office exactly as the register renders it', () => {
    expect(NI_COMPANY.registeredOffice).toBe('5 Felbrigge Road, Ilford, England, IG3 8DN')
  })

  it('leaves the jurisdiction unset, because the register page does not state it', () => {
    expect(NI_COMPANY.jurisdiction).toBeNull()
  })

  it('holds no placeholder anywhere — the brief forbids publishing brackets', () => {
    const line = statutoryDisclosure()
    expect(line).not.toMatch(/\[|\]|TBC|TODO|xxx/i)
  })
})

describe('statutoryDisclosure', () => {
  it('omits the jurisdiction while it is unconfirmed', () => {
    expect(statutoryDisclosure()).toBe(
      'Natural Intelligence Limited · Company number 12374971 · ' +
      'Registered office: 5 Felbrigge Road, Ilford, England, IG3 8DN',
    )
    expect(statutoryDisclosure()).not.toMatch(/Registered in/)
  })

  it('includes it the moment it is confirmed, with no other change', () => {
    const confirmed: CompanyDetails = { ...NI_COMPANY, jurisdiction: 'England and Wales' }
    expect(statutoryDisclosure(confirmed)).toBe(
      'Natural Intelligence Limited · Registered in England and Wales, ' +
      'company number 12374971 · ' +
      'Registered office: 5 Felbrigge Road, Ilford, England, IG3 8DN',
    )
  })

  it('follows a change of registered office, so a service address is one edit', () => {
    const serviceAddress: CompanyDetails = {
      ...NI_COMPANY,
      registeredOffice: '1 Example Street, London, EC1A 1AA',
    }
    expect(statutoryDisclosure(serviceAddress)).toContain('1 Example Street, London, EC1A 1AA')
    expect(statutoryDisclosure(serviceAddress)).not.toContain('Felbrigge')
  })
})
