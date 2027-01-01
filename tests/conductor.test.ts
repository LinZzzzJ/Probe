import test from 'node:test'
import assert from 'node:assert/strict'
import { facts, permitted, materialize, offers, proposal, verifyStudy, type RunData } from '../src/conductor'
import type { Driver, Op, Rack } from '../src/bench'
const op: Op = {
  mode: 'query',
  key: 'measure_vpp',
  label: '测量峰峰值',
  sensitive: false,
  unit: 'V',
  params: { channel: 1 },
  group: '',
}
const change: Op = { ...op, key: 'set_output', mode: 'choice', sensitive: true }
const drivers: Driver[] = [
  {
    model: 'T',
    brand: 'B',
    family: '',
    kind: '示波器',
    channels: 4,
    port: 'VISA',
    ops: [change, op, { ...op, key: 'measure_frequency' }],
  },
]
const plan: Rack = {
  slots: Array.from({ length: 32 }, (_, i) => ({
    id: 's' + i,
    name: 'PRIVATE',
    model: 'T',
    address: 'PRIVATE',
  })),
  steps: [],
}
const options = offers(
  plan,
  drivers,
  '核对频率',
  { s1: 3 },
  plan.slots.map((x) => x.id)
)
test('round robin candidates preserve all slots and selected channels without sending identifiers', () => {
  assert.equal(options.length, 60)
  assert.equal(new Set(options.map((x) => x.slot)).size, 32)
  assert.equal(options[1].op.key, 'measure_frequency')
  assert.equal(options[1].params.channel, 3)
  assert.equal(options[0].params.channel, 1)
  assert.ok(!options.some((x) => x.text.includes('PRIVATE')))
  assert.equal(offers(plan, drivers, '', {}, ['s1']).length, 2)
})
test('a model cannot supply executable arguments, repeated ids or control outputs', () => {
  for (const order of [['E1'], ['S1', 'S1'], [':OUT 1'], ['S1', 'S99']])
    assert.throws(() => proposal(order, options))
  assert.equal(permitted({ ...change, mode: 'query' }), false)
  assert.equal(permitted({ ...op, mode: 'native', key: 'dg5251.output' }), false)
  assert.throws(() => proposal(['S1'], [{ ...options[0], op: change }]))
  const item = materialize(proposal(['S2'], options))[0]
  assert.deepEqual(item.params, { channel: 3 })
  assert.equal(item.slot, 's1')
})
test('evidence remains bounded, preserves stop reason, requires completed references', () => {
  const steps = Array.from({ length: 128 }, () => materialize(options.slice(0, 1))[0])
  const run: RunData = {
    rows: [],
    job: {
      job: 'PRIVATE',
      status: 'error',
      message: 'PRIVATE',
      mode: 'demo',
      stopping: false,
      events: [{ event: 'complete', index: 108, status: 'limit', value: 3.3, detail: 'PRIVATE' }],
    },
  }
  const rows = facts({ ...plan, steps }, drivers, undefined, run)
  assert.ok(rows.length + options.length <= 100)
  assert.match(rows.find((x) => x.id === 'E109')!.text, /演练.*3.3.*已停止/)
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE/)
  const result = {
    claims: [{ refs: ['E108'], title: '', test: '', why: '' }],
    summary: '',
    order: ['S1'],
    missing: [],
  }
  assert.throws(() => verifyStudy(result, options, run))
  result.claims[0].refs = ['E109']
  assert.equal(verifyStudy(result, options, run)[0].id, 'S1')
})

import { portable, parsePlan } from '../src/benchFiles'
import { sameMeasurement } from '../src/conductor'
import type { Step } from '../src/model'
test('portable plans carry thresholds but no addresses, aliases, or board assignment', () => {
  const steps = materialize(options.slice(0, 1))
  steps[0].gate = [0, 1]
  steps[0].target = {
    project: 'PRIVATE',
    step: 'PRIVATE',
    ref: 'PRIVATE',
    reference: 'P',
    quantity: 'frequency',
    point: 'PRIVATE',
  }
  const data = portable({ ...plan, steps })
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE/)
  assert.deepEqual(parsePlan(data, drivers).steps[0].gate, [0, 1])
  assert.equal(parsePlan(data, drivers).slots[0].address, '')
  assert.throws(() => parsePlan({ ...data, steps: [{ ...steps[0], op: 'unknown' }] }, drivers))
  assert.throws(() => parsePlan({ ...data, steps: [steps[0], steps[0]] }, drivers))
})
test('linking a board point requires matching physical quantity, unit and instrument kind', () => {
  const step = { quantity: 'peak_to_peak' } as Step
  assert.ok(sameMeasurement(op, drivers[0], step))
  assert.ok(!sameMeasurement({ ...op, key: 'measure_mean' }, drivers[0], step))
  assert.ok(!sameMeasurement({ ...op, unit: 'mV' }, drivers[0], step))
  assert.ok(!sameMeasurement(op, { ...drivers[0], kind: '直流电源' }, step))
})
