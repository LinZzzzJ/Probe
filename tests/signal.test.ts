import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, parseTrace, envelope } from '../src/signal'
test('sine amplitude, RMS and hysteretic frequency use original samples', () => {
  const t = Array.from({ length: 1000 }, (_, i) => i * 1e-5),
    v = t.map((x) => 2 * Math.sin(2 * Math.PI * 1000 * x))
  const a = analyze({ t, v })
  assert.ok(Math.abs(a.frequency! - 1000) < 0.01)
  assert.ok(Math.abs(a.pp - 4) < 0.001)
  assert.ok(Math.abs(a.rms - Math.sqrt(2)) < 0.001)
  v[408] = 15
  assert.ok(envelope(v, 0, 1000).includes(408))
})
test('irregular or constant input has no inferred frequency', () => {
  assert.equal(analyze(parseTrace('time_s,voltage_v\n0,3\n1,3\n3,3')).frequency, undefined)
  assert.throws(() => parseTrace('0,2\n0,3'))
  assert.throws(() => parseTrace('0,2\n1,NaN'))
})
