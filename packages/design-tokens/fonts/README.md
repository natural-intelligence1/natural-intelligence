# Locally served brand fonts

Natural Intelligence serves its two brand families, and the one monospace family,
from this directory. Nothing here is fetched at build time or at run time from a
third party.

## Why these files exist

`next/font/google` fetches from `fonts.googleapis.com` **at build time**. Three
Production deployments have failed on that fetch. A build that depends on another
company's CDN being reachable is not a property a Production deployment should
have, and the Founder's Website mission (W1) and the clinical mission both
require the dependency to be resolved once, coherently, across the apps rather
than patched per app.

## What they are

| File | Family | Axis | Covers |
|---|---|---|---|
| `dm-sans-latin-wght-normal.woff2` | DM Sans | `wght` 100–1000 | body text, all weights |
| `cormorant-garamond-latin-wght-normal.woff2` | Cormorant Garamond | `wght` 300–700 | display, upright |
| `cormorant-garamond-latin-wght-italic.woff2` | Cormorant Garamond | `wght` 300–700 | display, italic |
| `jetbrains-mono-latin-wght-normal.woff2` | JetBrains Mono | `wght` 100–800 | monospace (web app only) |

Each is a **variable** font: one file spans the whole weight range, so four files
replace the twelve-plus static instances `next/font/google` was downloading.
Latin subset only — NI publishes in UK English.

## Provenance and licence

Taken verbatim from the Fontsource packages at version **5.3.1**:

- `@fontsource-variable/dm-sans`
- `@fontsource-variable/cormorant-garamond`
- `@fontsource-variable/jetbrains-mono`

All three are **SIL Open Font License 1.1**, which permits redistribution of the
font binaries, bundled with software, provided the licence travels with them. The
three licence texts sit beside the fonts in this directory. The packages remain
devDependencies of `@natural-intelligence/design-tokens` so the provenance is
recorded and the files can be refreshed with a version bump.

## Refreshing

```
cd packages/design-tokens
pnpm up @fontsource-variable/dm-sans @fontsource-variable/cormorant-garamond @fontsource-variable/jetbrains-mono
cp node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2 fonts/
# …and the other three, then re-run the three production builds.
```
