/*
 * Copy that is written, approved in intent, and NOT allowed to reach Production.
 *
 * The design handover states, four times in COPY.md and in five page elements,
 * that "100% of membership fees" go to subsidised care and free workshops. The
 * covering instruction said that claim had been removed from the design source.
 * It has not: `screens/impact.html` still renders a 120px orb whose entire
 * content is the glyph "100%", and the bullet beside it reading
 * `How "100%" was calculated` carries no `data-held` attribute at all — so
 * filtering the source on that attribute, which is the obvious approach, would
 * have shipped both.
 *
 * The commitment itself is genuine and the Founder means it. What is not settled
 * is the accounting: gross or net, VAT, refunds, processing fees, what counts as
 * qualifying expenditure, and how the allocation is reported. Until that is
 * settled, the brief requires an unquantified purpose statement in its place,
 * and forbids inventing impact results or implying charitable status.
 *
 * So this module holds BOTH: the approved wording, kept verbatim so nothing is
 * lost and the diff is one line when it is released, and the substitute that
 * actually renders. A test asserts that no held string can be rendered by
 * mistake.
 */

export interface HeldStatement {
  /** The approved wording. Never rendered while `released` is false. */
  readonly held: string
  /** What renders instead: the purpose, without the figure. */
  readonly substitute: string
  /** What has to be settled before `held` may be used. */
  readonly blockedOn: string
}

/** Flip to true only on the Founder's explicit authorisation. */
export const PERCENTAGE_COMMITMENT_RELEASED = false

export const MEMBERSHIP_BENEFIT: HeldStatement = {
  held: '100% of your fee will go to subsidised care and free workshops',
  substitute: 'Your fee supports subsidised care and free workshops',
  blockedOn: 'gross vs net, VAT, refunds, processing fees, qualifying expenditure',
}

export const WHERE_THE_FEE_GOES: HeldStatement = {
  held:
    '100% of membership fees will either subsidise consultations for people ' +
    'experiencing financial hardship, or help run free health workshops. ' +
    'We will publish the figures every year.',
  substitute:
    'Membership fees support subsidised consultations for people experiencing ' +
    'financial hardship, and free health workshops.',
  blockedOn:
    'the same accounting questions, plus whether an annual published figure is ' +
    'a commitment NI is ready to make',
}

/**
 * The string a page should render. Returns the substitute until the commitment
 * is released, so a page cannot accidentally render the held wording by reaching
 * for `.held` — there is no reason for a page to touch that property at all.
 */
export function renderable(s: HeldStatement): string {
  return PERCENTAGE_COMMITMENT_RELEASED ? s.held : s.substitute
}

/** Everything held, for the test that checks no page renders any of it. */
export const ALL_HELD: readonly HeldStatement[] = [
  MEMBERSHIP_BENEFIT,
  WHERE_THE_FEE_GOES,
]
