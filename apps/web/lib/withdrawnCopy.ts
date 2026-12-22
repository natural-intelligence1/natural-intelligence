/*
 * WITHDRAWN PUBLIC COPY — Founder positioning directive, 21 December 2026.
 *
 * The public website used to carry a three-clause statement, repeated across
 * heroes, bands, cards and footers:
 *
 *   "A qualified human practitioner is always responsible for clinical
 *    judgement. Natural Intelligence supports care; it does not replace medical
 *    care. Technology here organises and assists — it makes no clinical
 *    decision."
 *
 * It is withdrawn, together with the variations that said the same thing in
 * other words. The directive is explicit that it must NOT be replaced with
 * another version of the same message, so this file is a deny-list rather than
 * a replacement wording.
 *
 * WHY A LIST AND A TEST, NOT A COMMENT
 *
 * A comment asking people not to reintroduce copy does not survive contact with
 * a redesign. withdrawnCopy.test.ts reads the public pages and fails if any of
 * these phrases comes back, which is the only version of "cannot return" that
 * actually holds.
 *
 * WHAT THIS DOES NOT TOUCH
 *
 * Nothing here applies to:
 *   - the informed-consent journey (packages/db/src/consent/purposes.ts), where
 *     the AI-assisted processing wording is the lawful basis for the processing
 *     and must stay exactly as consented;
 *   - the practitioner agreements (packages/db/src/practitioners/agreements.ts),
 *     where clinical responsibility is a contractual term;
 *   - the Terms, the Privacy Notice, or any legal page;
 *   - emergency signposting and material scope statements, which PRESERVED_
 *     PUBLIC_COPY below requires to remain present.
 *
 * This is a positioning and copy change. It alters no clinical authority, no
 * signing requirement, no access control and no audit behaviour.
 */

/** Phrases that must not appear anywhere on the public website. Compared lower-case. */
export const WITHDRAWN_PUBLIC_COPY: readonly string[] = [
  // The three-clause statement and its fragments.
  'responsible for clinical judgement',
  'supports care; it does not replace medical care',
  'technology here organises and assists',
  'makes no clinical decision',
  'make no clinical decision',
  'organises and assists; it makes no clinical',

  // The same message in other words, which the directive also withdraws.
  'human expertise stays in charge',
  'human practitioners remain responsible for clinical decisions',
  'clinical decisions remain with qualified human practitioners',
  'people, not algorithms',
  'human-led',
  'human expertise at the centre',

  // A future PUBLIC practitioner directory, withdrawn 22 December 2026. The
  // network is a private operational resource serving NI Care. The route
  // architecture is deliberately retained — only the promise is withdrawn.
  'public directory',
  'directory coming soon',
  'directory is opening',
  'before publishing the directory',
  'directory follows once',
  'find a practitioner',

  // AI-as-the-product marketing, withdrawn from public promotional content.
  'an ai system that makes clinical decisions',
  'ai-powered',
  'artificial intelligence',
  'machine learning',
  'automated clinical reasoning',
] as const

/**
 * Disclosures that must REMAIN on the public website. The directive preserves
 * legally required and material disclosures, emergency signposting, clinical
 * safety warnings and accurate descriptions of service scope — so a later tidy
 * of "disclaimer text" cannot take these with it.
 *
 * Each entry names the file it must appear in, because a phrase surviving
 * somewhere is not the same as surviving where a reader will meet it.
 */
export const PRESERVED_PUBLIC_COPY: readonly { file: string; phrase: string; why: string }[] = [
  { file: 'lib/copy.ts', phrase: 'call 999',
    why: 'emergency signposting in the shared safety notice' },
  { file: 'lib/copy.ts', phrase: 'NHS 111',
    why: 'urgent-but-not-emergency signposting in the shared safety notice' },
  { file: 'lib/copy.ts', phrase: 'not an emergency service',
    why: 'material scope statement' },
  { file: 'app/about/page.tsx', phrase: 'An emergency service.',
    why: 'scope statement: what NI is not' },
  { file: 'app/about/page.tsx', phrase: 'In an emergency',
    why: 'the emergency block on the about page' },
  { file: 'app/ni-care/page.tsx', phrase: 'not an emergency service',
    why: 'emergency signposting on the paid care page' },
  { file: 'app/ni-care/page.tsx', phrase: 'NHS 111',
    why: 'urgent-care signposting on the paid care page' },
  { file: 'app/ni-care/page.tsx', phrase: 'not a substitute for medical',
    why: 'material scope statement: NI Care alongside NHS care, not instead of it' },
] as const

/**
 * Directories under apps/web/app that the deny-list does NOT cover.
 *
 * dashboard is the authenticated member area, which contains the informed
 * consent journey itself — the AI-assisted processing consent must appear
 * there verbatim. auth and api serve no promotional copy.
 */
export const NOT_PUBLIC_PROMOTIONAL = ['dashboard', 'auth', 'api'] as const
