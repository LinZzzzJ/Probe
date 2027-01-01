import test from 'node:test'
import assert from 'node:assert/strict'
import { scan, edges, decode } from '../src/events'
const w = (v: number[]) => ({ v, t: v.map((_, i) => i / 100000), label: 'test', notes: '', when: 'now' })
test('both polarities and adjacent excursions distinguish sample counts from duration', () => {
  const t = w([1, 3, 5, 4, -1, -2, 1, 1, 4])
  const r = scan(t, 0, 2)
  assert.deepEqual(
    r.events.map((e) => e.peak),
    [2, 5, 8]
  )
  assert.equal(r.out, 6)
  assert.equal(edges(w([1, 1])).high, undefined)
  assert.throws(() => scan(t, 5, 2))
})
test('8N1 echos a known byte and refuses inadequate sampling', () => {
  const t = w([1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 1].flatMap((b) => Array(10).fill(b)))
  const b = decode(t, 10000, 0.5)
  assert.equal(b.length, 1)
  assert.equal(b[0].value, 69)
  assert.ok(b[0].valid)
  assert.throws(() => decode(t, 30000, 0.5))
})
