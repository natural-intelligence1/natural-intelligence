// ─── Founder-review preview fonts ─────────────────────────────────────────────
//
// These were five separate next/font/google loader sites, each fetching from
// fonts.googleapis.com at build time. They are now one re-export of the admin
// app's locally served families (see apps/admin/app/fonts.ts and
// packages/design-tokens/fonts). The variable names and weight ranges are
// unchanged, so the preview pages render exactly as before.

export { displayFont, bodyFont } from '@/app/fonts'
