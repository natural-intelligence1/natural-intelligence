import type { AssuranceVerdict, GenuineDataVerdict } from '@natural-intelligence/db'

// Mirrors TestingModeBanner's rule: a state that could not be established is
// never rendered as the safe one. Satisfied and not-enforced-but-ready render
// nothing, because a banner that appears on every page stops being read.

export function AssuranceBanner(
  { verdict, genuine }: { verdict: AssuranceVerdict; genuine: GenuineDataVerdict },
) {
  if (verdict.kind === 'satisfied') return null
  if (verdict.kind === 'not_enforced' && verdict.verifiedFactors >= 2) return null

  const amber = 'border-amber-400 bg-amber-50 text-amber-950'
  const red = 'border-red-500 bg-red-50 text-red-950'

  const tone = verdict.kind === 'recovery_not_established' ? red : amber
  const heading = verdict.kind === 'recovery_not_established'
    ? 'Second-factor authentication is not protecting this session'
    : 'Second-factor authentication is not enforced'

  return (
    <div className={`border-b-2 px-6 py-3 text-sm ${tone}`} role="status">
      <p className="font-semibold">{heading}</p>
      <p className="mt-1">{verdict.message}</p>
      {!genuine.permitted && (
        <p className="mt-1 font-medium">
          Genuine health records are REFUSED while this is the position. Ordinary administrative
          work continues; the enforcement gap is not a route to real records.
        </p>
      )}
      <p className="mt-1 text-xs opacity-80">
        Verified factors on this account: {verdict.verifiedFactors}
        {verdict.currentLevel ? ` · session assurance: ${verdict.currentLevel}` : ' · session assurance: unknown'}
      </p>
    </div>
  )
}
