// ─── One font loader for the connected previews ─────────────────────────────
//
// WHY THIS FILE EXISTS. Three preview pages — case-overview, client-today and
// signed-protocol — each called Cormorant_Garamond({ ... }) with a BYTE-
// IDENTICAL configuration, and app/layout.tsx calls DM_Sans separately. That
// gave the admin app five next/font/google loader sites against the care app's
// one, and next/font/google fetches from fonts.googleapis.com AT BUILD TIME.
//
// Three consecutive Production builds of this app failed with
//
//     app/layout.tsx
//     An error occurred in `next/font`.
//     TypeError: Cannot read properties of null (reading '1')
//       at .../@next/font/dist/google/loader.js:112:78
//
// which is that loader's regex finding nothing in a response it expected to be
// CSS — the signature of the font service answering with something else, such
// as a rate-limit page. The care and web apps built from the same commit at the
// same moment and succeeded; they issue far fewer font requests. Nothing in
// this release changed any font import, and the identical admin code built
// successfully forty minutes earlier, so the code was never the fault — the
// number of build-time requests to a third party was.
//
// Declaring the shared font once is the smallest change that reduces them. It
// is a pure refactor: same family, same weights, same styles, same CSS variable
// name, so nothing renders differently.
//
// This narrows the exposure; it does not remove it. Any next/font/google call
// still makes the build depend on a third-party service being reachable, which
// is a poor property for a Production deployment. Self-hosting these two
// families with next/font/local removes it outright and is the proper fix —
// deliberately not done here, because vendoring binary font files across three
// apps needs its own visual verification and should not ride along inside a
// deployment repair.

import { Cormorant_Garamond, DM_Sans } from 'next/font/google'

export const displayFont = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-display',
})

// The same three pages also each declared this one identically. Note the
// weights differ from app/layout.tsx's DM_Sans (300–600, --font-dm-sans), so
// the two are genuinely different instances and are not merged.
export const bodyFont = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-body',
})
