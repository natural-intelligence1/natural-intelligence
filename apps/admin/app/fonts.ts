// ─── Locally served brand fonts ───────────────────────────────────────────────
//
// next/font/google fetches from fonts.googleapis.com AT BUILD TIME, and three
// Production deployments have failed on that fetch. These variable font files
// live in the repository (packages/design-tokens/fonts, SIL OFL 1.1, with the
// licence texts beside them), so a build needs no third party to be reachable.
// One variable file spans the whole weight range, replacing the twelve-plus
// static instances next/font/google was downloading.
//
// The CSS variable names and weight ranges match what the apps asked Google for,
// so no component needed to change.
//
// Every path below is written out in full on purpose. Next refuses a font
// loader argument it cannot read statically — a shared `const FONTS` prefix and
// a template literal fail the build with "Font loader values must be explicitly
// written literals". Do not factor these strings out.

// The admin app needs a third instance, --font-body, because the Founder-review
// previews declared DM Sans again under their own variable name at weights
// 400–600. Both now come from the same file; only the variable name differs.

import localFont from 'next/font/local'

export const dmSans = localFont({
  src:      '../../../packages/design-tokens/fonts/dm-sans-latin-wght-normal.woff2',
  variable: '--font-dm-sans',
  weight:   '300 600',
  display:  'swap',
})

export const bodyFont = localFont({
  src:      '../../../packages/design-tokens/fonts/dm-sans-latin-wght-normal.woff2',
  variable: '--font-body',
  weight:   '400 600',
  display:  'swap',
})

export const displayFont = localFont({
  src: [
    {
      path:  '../../../packages/design-tokens/fonts/cormorant-garamond-latin-wght-normal.woff2',
      style: 'normal',
    },
    {
      path:  '../../../packages/design-tokens/fonts/cormorant-garamond-latin-wght-italic.woff2',
      style: 'italic',
    },
  ],
  variable: '--font-display',
  weight:   '300 600',
  display:  'swap',
})
