import test from 'node:test'
import assert from 'node:assert/strict'
import { spectrum } from '../src/spectrum'
test('Hann spectrum removes DC and recovers aligned peak amplitude', () => {
  const t = Array.from({ length: 1260 }, (_, i) => i / 1024),
    v = t.map((s) => 3.3 + 0.025 * Math.sin(2 * Math.PI * 64 * s))
  const r = spectrum({ t, v })!
  assert.equal(r.n, 1024)
  assert.equal(r.peakHz, 64)
  assert.ok(Math.abs(r.top - 0.025) < 1e-9)
  assert.equal(spectrum({ t, v: t.map(() => 1) })!.top, 0)
  assert.equal(spectrum({ t, v: t.map((_, i) => (i % 2 ? -1 : 1)) })!.top, 1)
  t[6] += 0.0002
  assert.equal(spectrum({ t, v }), undefined)
  assert.equal(spectrum({ t: [0, 0.01], v: [0, 1] }), undefined)
})
