import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry, allPoints } from '../src/model'
import { buildIndex, findMatches } from '../src/search'
import { afterReading, latestByStep } from '../src/workflow'

const { board, steps, history } = demoSession()
const index = buildIndex(board, steps, allPoints(board))
test('search prioritizes exact matches, distinguishes steps and pads, and accepts full-width input', () => {
  const hits = findMatches(index, ' Ｔｐ３  ')
  assert.deepEqual(
    hits.map((h) => h.target.kind),
    ['pad', 'step']
  )
  assert.equal(findMatches(index, '3V3 TP3')[0].title, 'TP3')
  assert.equal(findMatches(index, 'i2c')[0].target.kind, 'step')
  assert.equal(findMatches(index, 'U2')[0].target.kind, 'part')
  assert.equal(findMatches(index, 'U2.1').length, 0)
  assert.equal(findMatches(index, 'ZZZ').length, 0)
  assert.ok(findMatches(index, '').every((h) => h.target.kind === 'command'))
})
test('search includes real pad numbers and preserves side and coordinates', () => {
  const b = { ...board, demo: false },
    pins = allPoints(b)
  const p = pins.find((p) => p.ref === 'U2.2')!
  p.side = 'bottom'
  const real = buildIndex(b, steps, pins)
  assert.deepEqual(findMatches(real, 'u2.2 3v3')[0].target, { kind: 'pad', point: p })
  assert.equal(findMatches(real, 'GND', 2).length, 2)
  assert.equal(findMatches(real, 'openexp')[0].target.kind, 'command')
})
test('an explicit upstream check preserves the anomaly and jumps back to retest after a pass', () => {
  const fault = makeEntry(steps[2], 2.81, 'manual', 'DMM')
  assert.equal(afterReading(steps, 2, history, fault).index, 2)
  assert.equal(afterReading(steps, 2, history, fault, 1).index, 1)
  assert.equal(afterReading(steps, 2, history, fault, 0).index, 2)
  const rows = [...history, fault]
  const ok = makeEntry(steps[1], 5.02, 'manual', 'DMM')
  assert.deepEqual(afterReading(steps, 1, rows, ok), { index: 2, report: false, returning: true })
  assert.equal(afterReading(steps, 1, rows, { ...ok, mode: 'demo' }).returning, false)
  const fixed = makeEntry(steps[2], 3.3, 'manual', 'DMM')
  assert.equal(latestByStep([...rows, fixed]).get(steps[2].id), fixed)
  assert.equal(afterReading(steps, 2, rows, fixed).index, 3)
})
test('reports open after filling skipped steps and keep all measurement attempts', () => {
  const entries = steps.map((s) => makeEntry(s, s.sample!, 'demo', 'DMM'))
  const last = steps.length - 1
  assert.equal(afterReading(steps, last, history, entries[last]).index, 2)
  assert.equal(afterReading(steps, last, entries.slice(0, last), entries[last]).report, true)
  assert.equal(entries.length, steps.length)
})
