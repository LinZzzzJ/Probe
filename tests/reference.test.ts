import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry } from '../src/model'
import { baseline, comparisons, tableCSV } from '../src/reference'
import type { Project } from '../src/storage'
const p = { ...demoSession(), id: 'id', updated: 1, mode: 'demo' } as Project
const conditions = { revision: 'A', serial: 'one', setup: 'bench' }
test('matched measurement shows delta without promoting it into a pass criterion', () => {
  const reference = baseline(p, conditions)
  const r = { ...p.history[1], value: 5.1 }
  const comp = { ...p, reference, history: [r], conditions }
  assert.ok(Math.abs(comparisons(comp)[1].delta! - 0.082) < 1e-8)
  for (const mismatch of [{ device: 'other' }, { mode: 'manual' as const }, { instrumentId: 'new' }])
    assert.equal(comparisons({ ...comp, history: [{ ...r, ...mismatch }] })[1].delta, undefined)
  assert.equal(comparisons({ ...comp, conditions: { ...conditions, revision: 'B' } })[1].delta, undefined)
})
test('rejects unresolved anomalies and escapes spreadsheet formulas', () => {
  assert.throws(() => baseline({ ...p, history: [makeEntry(p.steps[2], 1.5, 'demo', 'DMM')] }, conditions))
  assert.ok(tableCSV([['=2+2', -1]]).includes("'=2+2"))
})
