import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry } from '../src/model'
import { faultTree } from '../src/faults'
test('only newer compatible upstream evidence changes the fault tree', () => {
  const p = { ...demoSession(), mode: 'manual' as const, id: 'id', updated: 1 }
  const [a, b] = p.steps.slice(1)
  const good = makeEntry(a, 5, 'manual', 'A'),
    bad = makeEntry(b, 1.5, 'manual', 'A')
  p.history = [good, bad]
  assert.equal(faultTree(p, 'manual', 2)?.candidates[0].i, 1)
  assert.equal(faultTree(p, 'demo', 2), undefined)
  p.history.push({ ...good, setup: 'changed' })
  assert.equal(faultTree(p, 'manual', 2)?.hyps[1].state, '待验证')
  p.history.push(good)
  assert.equal(faultTree(p, 'manual', 2)?.hyps[1].state, '本次回查不支持')
  p.history.push(makeEntry(b, 3.3, 'manual', 'A'))
  assert.equal(faultTree(p, 'manual', 2), undefined)
})
