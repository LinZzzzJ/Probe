import assert from 'node:assert/strict'
import test from 'node:test'
import { streams, summarizeReadings } from '../src/telemetry'
import type { Rack } from '../src/bench'
import type { Job, StationRow } from '../src/benchPlan'
test('monitor splits slots, channels and the same channel on different points', () => {
  const plan = {
    slots: [],
    steps: [1, 1, 2, 1, 1].map((channel, i) => ({
      id: String(i),
      slot: i === 3 ? 'b' : 'a',
      op: 'read',
      params: { channel },
      target: {
        project: 'a',
        step: '1',
        ref: 'TP',
        reference: 'GND',
        quantity: 'dc_voltage',
        point: i === 4 ? 'P2' : 'P1',
      },
    })),
  } as Rack
  const rows = plan.steps.map(() => ({ unit: 'V' })) as StationRow[]
  const job = { events: rows.map((_, index) => ({ event: 'complete', index, value: 2 + index })) } as Job
  assert.equal(streams(plan, rows, job).length, 4)
  assert.equal(streams(plan, rows, job, 2)[0].samples.length, 2)
  assert.equal(streams(plan, rows, job, 1)[0].samples.length, 1)
})
test('unbiased sample deviation and no invented deviations for a single observation', () => {
  assert.equal(summarizeReadings([5])!.sd, undefined)
  assert.equal(summarizeReadings([2, 3, 4])!.sd, 1)
  assert.equal(summarizeReadings([NaN]), undefined)
  assert.doesNotMatch(summarizeReadings([1, 1])!.coords, /NaN/)
})
