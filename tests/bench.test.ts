import { append, moveStep } from '../src/benchPlan'
import test from 'node:test'
import assert from 'node:assert/strict'
import { filterBy, newSlot, type Driver } from '../src/bench'
test('instrument rack supports multi-word searches and two devices of the same model', () => {
  const d = { model: 'DS1054Z', kind: '示波器', brand: 'RIGOL' } as Driver
  assert.equal(filterBy('rigol DS10', d.brand, d.model), true)
  assert.equal(filterBy('siglent DS10', d.brand, d.model), false)
  const s = newSlot(d, []),
    s2 = newSlot(d, [s])
  assert.notEqual(s.id, s2.id)
  assert.notEqual(s.name, s2.name)
  assert.equal(s2.address, '')
  const op: import('../src/bench').Op = {
    key: 'op',
    label: '频率',
    mode: 'query',
    unit: 'Hz',
    sensitive: false,
    group: '测量',
    params: { channel: 1 },
  }
  const plan = append(append({ steps: [], slots: [s, s2] }, s, op), s2, op)
  const reordered = moveStep(plan.steps, 0, 1)
  assert.equal(reordered[0].slot, s2.id)
  assert.equal(plan.steps[0].slot, s.id)
})
