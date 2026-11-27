import assert from 'node:assert/strict'
import { build } from 'esbuild'

const compiled = await build({
  entryPoints: ['packages/core/src/domain/qso/normalizer.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false
})
const { normalizeRawQso } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`
)

const DEFAULT_FUTURE_TOLERANCE_SECONDS = 120
const now = 2_000_000_000

const validRes = normalizeRawQso(
  {
    timestamp: now - 1,
    fromCallsign: 'BG1ABC',
    toCallsign: 'BG1DEF'
  },
  { nowSeconds: now }
)
assert.equal(validRes.ok, true)

const toleranceRes = normalizeRawQso(
  {
    timestamp: now + DEFAULT_FUTURE_TOLERANCE_SECONDS,
    fromCallsign: 'BG1ABC',
    toCallsign: 'BG1DEF'
  },
  { nowSeconds: now }
)
assert.equal(toleranceRes.ok, true)

const futureRes = normalizeRawQso(
  {
    timestamp: now + DEFAULT_FUTURE_TOLERANCE_SECONDS + 1,
    fromCallsign: 'BG1ABC',
    toCallsign: 'BG1DEF'
  },
  { nowSeconds: now }
)
assert.equal(futureRes.ok, false)
assert.equal(futureRes.reasonCode, 'FUTURE_TIMESTAMP')

const zeroRes = normalizeRawQso(
  {
    timestamp: 0,
    fromCallsign: 'BG1ABC',
    toCallsign: 'BG1DEF'
  },
  { nowSeconds: now }
)
assert.equal(zeroRes.ok, false)
assert.equal(zeroRes.reasonCode, 'INVALID_TIMESTAMP')

console.log('QSO 校验与未来时间戳容差检查通过')
