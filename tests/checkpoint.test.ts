import test from 'node:test'
import assert from 'node:assert/strict'
import { needsSnapshot } from '../src/checkpoint'
import { demoSession } from '../src/model'
test('take one prior measurement or plan snapshot, ignore navigation and other projects', () => {
  const p = { ...demoSession(), id: 'test', updated: 0, mode: 'demo' as const }
  assert.equal(needsSnapshot(undefined, p), false)
  assert.equal(needsSnapshot(p, { ...p, current: 3 }), false)
  assert.equal(needsSnapshot(p, { ...p, steps: p.steps.slice(1) }), true)
  assert.equal(needsSnapshot(p, { ...p, history: [{ when: 'now' } as never] }), true)
  assert.equal(needsSnapshot(p, { ...p, id: 'other', steps: [] }), false)
})
