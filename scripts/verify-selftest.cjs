// Self-test for the release gate's own diagnostic.
//
//   node scripts/verify-selftest.cjs
//
// A gate that reports "FAIL — Error:" with no cause is worse than no gate: three
// builds failed that way in one run and the reason had to be hunted by hand.
// This proves verify.mjs's firstError() against the REAL captured output of a
// build that genuinely failed (scripts/fixtures/), by lifting the shipped source
// of the helper out of verify.mjs rather than retyping it — so the test cannot
// drift away from the code it is testing.
const fs = require('fs')
const path = require('path')
const HERE = __dirname
const verifyPath = process.argv[2] || path.join(HERE, 'verify.mjs')
const failLog = process.argv[3] || path.join(HERE, 'fixtures/next-build-font-literal-failure.log')
const passLog = process.argv[4] || path.join(HERE, 'fixtures/next-build-success.log')

const src = fs.readFileSync(verifyPath, 'utf8').replace(/\r\n/g, '\n')

// Lift plain(), NOISE and firstError() verbatim from the shipped file.
const grab = (re, label) => {
  const m = src.match(re)
  if (!m) { console.error('FAIL: could not lift ' + label + ' from verify.mjs'); process.exit(1) }
  return m[0]
}
const plainSrc = grab(/^const plain = [\s\S]*?\n(?=\n|const |\/\/)/m, 'plain()')
const noiseSrc = grab(/^const NOISE = .*$/m, 'NOISE')
const isPathSrc = grab(/^const IS_PATH = .*$/m, 'IS_PATH')
const firstErrorSrc = grab(/^const firstError = \(raw\) => \{[\s\S]*?\n\}/m, 'firstError()')

// eslint-disable-next-line no-eval
const firstError = eval(
  `(() => { ${plainSrc}\n${noiseSrc}\n${isPathSrc}\n${firstErrorSrc}\n return firstError })()`)

let failures = 0
const check = (name, got, predicate, want) => {
  const ok = predicate(got)
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}\n        got: ${JSON.stringify(got)}`)
  if (!ok) { console.log(`        want: ${want}`); failures++ }
}

console.log('firstError() against real build output\n')

const failing = fs.readFileSync(failLog, 'utf8')
check(
  'the real font-literal failure names its cause',
  firstError(failing),
  (g) => /Font loader values must be explicitly written literals/i.test(g),
  'the "Font loader values must be explicitly written literals" message',
)
check(
  'and does not degrade to the old empty "Error:"',
  firstError(failing),
  (g) => g.trim().length > 10 && !/^error:?\s*$/i.test(g),
  'a non-empty message',
)

if (passLog && fs.existsSync(passLog)) {
  check(
    'a clean build yields the honest fallback, not a false cause',
    firstError(fs.readFileSync(passLog, 'utf8')),
    (g) => g === 'see the build output above',
    'the fallback string',
  )
}

check(
  'a bare marker with nothing after it falls back rather than returning empty',
  firstError('Failed to compile.\n\nError:\n   ,----\n   |\n   `----\n'),
  (g) => g === 'see the build output above',
  'the fallback string',
)
check(
  'a module-resolution failure is recognised too',
  firstError('Module not found: Cannot resolve "@natural-intelligence/nope"'),
  (g) => /Cannot resolve/.test(g),
  'the resolution message',
)

console.log(`\n${failures === 0 ? 'ALL PASSED' : failures + ' CHECK(S) FAILED'}`)
process.exit(failures === 0 ? 0 : 1)
