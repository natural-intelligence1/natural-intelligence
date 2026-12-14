// ─── Synopsis — the Professional Intelligence Pack for this case ─────────────
//
// WHAT THIS REPLACES, AND A CORRECTION
//
// A NotYetAvailable stub whose explanation said that "nothing anywhere
// generates a review pack". That was wrong. generateAndStoreReviewPack has
// existed since Sprint 3 and the admin app calls it. The accurate position was
// narrower: PRACTITIONER_REVIEW_PACKS_ENABLED is off, the workspace therefore
// took the raw identified path that 0052 emptied, and no pack had ever been
// generated for any case.
//
// WHY THIS PAGE READS A PACK AND NOT THE INTAKE
//
// 0052 removed the practitioner's direct read of intake, BioHub and laboratory
// records, on a coupling rule stated in its own first paragraph: apply it ONLY
// with the de-identified review-pack rollout. Reaching past that with the
// admin client is the bypass synopsis.ts's header exists to forbid. So this
// page reads the pack, which is the source a practitioner is permitted to read,
// and nothing else.
//
// THE FOUR OUTCOMES
//
// A pack, an empty record, a refusal, and a failed read are four different
// things and they used to arrive here as the same null. A practitioner shown
// "no information recorded" when the truth is "you are not authorised" or "the
// read failed" is being told something false about their client. Each is now
// named, and the page says which one it is.
//
// AUTHORITY
//
// None is established here. The (workspace) layout runs the database's own
// can_access_case_care_profile before any child renders and returns notFound()
// on refusal. RLS on practitioner_review_packs then answers the narrower
// question of whether THIS reader may see THIS pack.

import type { Metadata } from 'next'
import { createServerSupabaseClient } from '@natural-intelligence/db'
import { fetchReviewPack } from '@natural-intelligence/db/practitioners'
import type { ProfessionalPack, PackItem } from '@natural-intelligence/db/practitioners'
import { T, FONT_DISPLAY } from '@/components/workspace/caseTheme'

export const metadata: Metadata = { title: 'Synopsis — NI Care' }

// An authority-scoped read must never be served from a previous visitor's result.
export const dynamic = 'force-dynamic'

const PROVENANCE_LABEL: Record<string, string> = {
  client_reported: 'Client reported',
  practitioner_observed: 'Practitioner observed',
  practitioner_verified: 'Practitioner verified',
  professional_conclusion: 'Professional conclusion',
}

function Banner({ tone, title, body }: { tone: 'warn' | 'neutral'; title: string; body: string }) {
  const warn = tone === 'warn'
  return (
    <div style={{
      background: warn ? T.warnBg : T.sunken,
      border: `1px solid ${warn ? T.warnBorder : T.border}`,
      color: warn ? T.warnText : T.text2,
      borderRadius: 10, padding: '14px 16px', marginBottom: 20,
    }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 14, lineHeight: 1.55 }}>{body}</div>
    </div>
  )
}

function Row({ item }: { item: PackItem }) {
  return (
    <li style={{ padding: '10px 0', borderBottom: `1px solid ${T.border}`, listStyle: 'none' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600, color: T.text }}>{item.label}</span>
        <span style={{ fontSize: 11, color: T.muted, textTransform: 'uppercase', letterSpacing: '.04em' }}>
          {PROVENANCE_LABEL[item.provenance] ?? item.provenance}
        </span>
        {item.disclosure === 'normalised' && (
          <span style={{ fontSize: 11, color: T.goldInk, background: T.goldWash,
                         border: `1px solid ${T.goldPale}`, borderRadius: 4, padding: '1px 6px' }}>
            shortened for de-identification
          </span>
        )}
      </div>
      <div style={{ marginTop: 4, color: T.text2, fontSize: 15 }}>
        {Array.isArray(item.value) ? (item.value as unknown[]).map(String).join(' · ') : String(item.value ?? '—')}
      </div>
      <div style={{ marginTop: 3, fontSize: 11, color: T.muted }}>
        {item.sourceRef}
        {item.at ? ` · dated ${item.at.slice(0, 10)}` : ''}
        {item.capturedAt ? ` · captured ${item.capturedAt.slice(0, 10)}` : ''}
      </div>
    </li>
  )
}

export default async function Page({ params }: { params: { caseId: string } }) {
  const supabase = createServerSupabaseClient()
  const result = await fetchReviewPack(supabase, params.caseId)

  const shell = (children: React.ReactNode) => (
    <div style={{ maxWidth: 820 }}>
      <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: T.text, margin: '0 0 6px' }}>
        Synopsis
      </h1>
      <p style={{ color: T.muted, fontSize: 14, margin: '0 0 24px' }}>
        The de-identified Professional Intelligence Pack for this case. Deterministic and
        source-linked: nothing here is interpreted, grouped or concluded.
      </p>
      {children}
    </div>
  )

  if (result.outcome === 'read_failed') {
    return shell(
      <Banner tone="warn" title="The pack could not be read"
        body={`${result.message} Technical detail: ${result.detail}. Do not treat this screen as the client's record.`} />,
    )
  }

  if (result.outcome === 'not_authorised') {
    return shell(<Banner tone="warn" title="Not authorised for this case" body={result.message} />)
  }

  if (result.outcome === 'empty_record') {
    return shell(
      <Banner tone="neutral" title="No pack has been generated yet"
        body={`${result.message} Until one exists there is nothing a practitioner is permitted to read — this is a gap in preparation, not a client with nothing recorded.`} />,
    )
  }

  const pack = result.row.pack as unknown as ProfessionalPack
  const sections = Array.isArray(pack?.sections) ? pack.sections : []

  return shell(
    <>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'baseline', marginBottom: 20 }}>
        <span style={{ fontWeight: 600, color: T.text }}>{result.row.pseudonym}</span>
        <span style={{ fontSize: 13, color: T.muted }}>pack v{result.row.pack_version}</span>
        <span style={{ fontSize: 13, color: T.muted }}>
          generated {result.row.generated_at?.slice(0, 10)}
        </span>
      </div>

      {result.stale && (
        <Banner tone="warn" title="The record has moved since this pack was built"
          body="Something was recorded after this pack was generated and is therefore not in it. Ask an administrator to regenerate before relying on it." />
      )}

      {pack?.audience && !pack.audience.clinical && (
        <Banner tone="neutral" title="Non-clinical pack" body={pack.audience.note} />
      )}

      {Array.isArray(pack?.withheld) && pack.withheld.length > 0 && (
        <Banner tone="warn"
          title={`${pack.withheld.length} item(s) withheld by the de-identification rule`}
          body="These are held back, not absent from the record. They are listed below with the reason, so you can ask for what you need rather than work from a pack that looks complete." />
      )}

      {sections.map((s) => (
        <section key={s.id} style={{ marginBottom: 26 }}>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: T.text, margin: '0 0 8px' }}>
            {s.title}
          </h2>
          {s.items.length === 0
            ? <p style={{ color: T.muted, fontSize: 14, margin: 0 }}>{s.emptyState}</p>
            : <ul style={{ margin: 0, padding: 0 }}>{s.items.map((i) => <Row key={i.sourceRef} item={i} />)}</ul>}
        </section>
      ))}

      {Array.isArray(pack?.withheld) && pack.withheld.length > 0 && (
        <section style={{ marginBottom: 26 }}>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: T.text, margin: '0 0 8px' }}>
            Withheld by de-identification
          </h2>
          <ul style={{ margin: 0, padding: 0 }}>
            {pack.withheld.map((w) => (
              <li key={w.sourceRef} style={{ listStyle: 'none', padding: '8px 0', borderBottom: `1px solid ${T.border}` }}>
                <div style={{ fontWeight: 600, color: T.text }}>{w.label}</div>
                <div style={{ fontSize: 14, color: T.text2 }}>{w.reason}</div>
                <div style={{ fontSize: 11, color: T.muted }}>{w.sourceRef}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {Array.isArray(pack?.conflicts) && pack.conflicts.length > 0 && (
        <section style={{ marginBottom: 26 }}>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: T.text, margin: '0 0 8px' }}>
            Conflicting readings
          </h2>
          <ul style={{ margin: 0, padding: 0 }}>
            {pack.conflicts.map((c) => (
              <li key={c.sourceRef} style={{ listStyle: 'none', padding: '8px 0', borderBottom: `1px solid ${T.border}` }}>
                <div style={{ fontWeight: 600, color: T.text }}>{c.label}</div>
                <div style={{ fontSize: 14, color: T.text2 }}>
                  {c.readings.map((r) => `${String(r.value)}${r.at ? ` (${r.at.slice(0, 10)})` : ''}`).join('  ·  ')}
                </div>
                <div style={{ fontSize: 13, color: T.muted }}>{c.note}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {Array.isArray(pack?.missing) && pack.missing.length > 0 && (
        <section style={{ marginBottom: 26 }}>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: T.text, margin: '0 0 8px' }}>
            Absent from the record
          </h2>
          <p style={{ color: T.muted, fontSize: 13, margin: '0 0 8px' }}>
            Absence is never a negative clinical finding. A question nobody asked says nothing about the client.
          </p>
          <ul style={{ margin: 0, padding: 0 }}>
            {pack.missing.map((m) => (
              <li key={m.sourceRef} style={{ listStyle: 'none', padding: '8px 0', borderBottom: `1px solid ${T.border}` }}>
                <div style={{ fontWeight: 600, color: T.text }}>{m.label}</div>
                <div style={{ fontSize: 14, color: T.text2 }}>{m.note}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p style={{ fontSize: 12, color: T.muted, marginTop: 28, lineHeight: 1.6 }}>
        {pack?.note}
      </p>
    </>,
  )
}
