// ─── NI Knowledge: nothing clinical is published unsigned ─────────────────────
//
// The approved design source rules on this directly. Every NI article must show
// a named author, their credentials, a review date and the education-only line,
// and the handover's own note says the six older unsigned articles "stay off
// until re-authored".
//
// They were not off. All six were `status = 'published'` in Production with
// `author_id` NULL and `body` NULL — so `/resources/[id]` rendered a title, a
// description and nothing else, attributed to nobody, on subjects like reading
// your own blood work, thyroid interpretation and supplement quality. A reader
// could not tell whether a qualified practitioner stood behind any of it,
// because none did.
//
// This gate is display-layer only, exactly like the directory-truth fix: no row
// is modified, no status is changed, and restoring an article is a matter of
// giving it an author and a body. Production data is untouched, so the Founder
// keeps the decision about whether those six are re-authored or retired.
//
// Scope is deliberately narrow. A written piece — an article or a guide — is NI
// speaking, so it needs a name and a body behind it. A link out to someone
// else's video or podcast is a recommendation, not an NI article, and carries no
// body by nature; those are left alone.

/** Resource types that are NI writing something, rather than pointing at it. */
const NI_AUTHORED = new Set(['article', 'guide'])

/** The shape both the list and the detail page already select. */
export interface AttributableResource {
  resource_type?: string | null
  body?: string | null
  profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null
}

function authorName(row: AttributableResource): string | null {
  const p = row.profiles
  const one = Array.isArray(p) ? p[0] : p
  const name = one?.full_name?.trim()
  return name ? name : null
}

/**
 * Whether a resource may be shown to the public.
 *
 * An NI-authored piece needs both a named author and actual body text. Anything
 * else — a link out — is unaffected.
 */
export function isPubliclyAttributed(row: AttributableResource): boolean {
  if (!NI_AUTHORED.has(row.resource_type ?? '')) return true
  return authorName(row) !== null && (row.body?.trim().length ?? 0) > 0
}

/** The author's display name, or null when the piece is unsigned. */
export function attributedAuthor(row: AttributableResource): string | null {
  return authorName(row)
}
