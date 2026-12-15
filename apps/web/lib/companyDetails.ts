/*
 * NI's statutory identity, as a limited company must state it.
 *
 * VERIFIED AT THE REGISTER on 15 December 2026, from the Companies House page
 * for company 12374971 — not from a name search, which matters more than it
 * sounds: the register returns at least two other UK companies under
 * near-identical names, one of them with a different director entirely. The
 * discriminator that proves this is NI's company is the previous name,
 * AUTOMATANTS LIMITED (23 Dec 2019 – 10 Feb 2026), which matches both the
 * Founder's own company-papers folder and a letter to HMRC of 23 April 2026
 * signed as Director of Natural Intelligence Limited.
 *
 * The brief forbids inventing any of this and forbids substituting a similarly
 * named company. So every field below is a quotation, and the one field the
 * register's overview page does NOT carry — the jurisdiction — is deliberately
 * absent rather than guessed. "Registered in England and Wales" is almost
 * certainly right for an office in England, but almost certainly is not a
 * standard for a statutory disclosure. The certificate of incorporation states
 * it; it is in the Founder's folder as an image scan.
 *
 * TWO THINGS THE FOUNDER MAY WANT TO CHANGE, both one line here:
 *
 *   The registered office is a residential address. It is already public on the
 *   register and company law requires it on the site, so publishing breaks
 *   nothing — but a website broadcasts it far more widely than the register
 *   does, and a service address is the ordinary answer. Swap `registeredOffice`.
 *
 *   The SIC codes on the register (69201 accounting, 70229 consultancy, 72190
 *   research and development, 85590 other education) describe a different
 *   business from the one this site presents. Not a website change, but the
 *   confirmation statement due 22 December 2026 is the moment to fix it.
 */

export interface CompanyDetails {
  /** Exactly as the register spells it. */
  readonly registeredName: string
  readonly companyNumber: string
  /** Exactly as the register renders it, commas and all. */
  readonly registeredOffice: string
  /**
   * The jurisdiction of registration. Null until confirmed from the certificate
   * of incorporation — the register's overview page carries no such field, and
   * the brief says not to infer. Rendered only when set.
   */
  readonly jurisdiction: string | null
}

export const NI_COMPANY: CompanyDetails = {
  registeredName: 'Natural Intelligence Limited',
  companyNumber: '12374971',
  registeredOffice: '5 Felbrigge Road, Ilford, England, IG3 8DN',
  jurisdiction: null,
}

/**
 * The footer line. Built from whichever fields are actually known, so an
 * unconfirmed jurisdiction is omitted rather than filled with a placeholder —
 * the brief's instruction is to omit missing content, not to publish brackets.
 */
export function statutoryDisclosure(c: CompanyDetails = NI_COMPANY): string {
  const parts = [
    c.registeredName,
    c.jurisdiction
      ? `Registered in ${c.jurisdiction}, company number ${c.companyNumber}`
      : `Company number ${c.companyNumber}`,
    `Registered office: ${c.registeredOffice}`,
  ]
  return parts.join(' · ')
}
