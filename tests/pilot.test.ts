import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession } from '../src/model'
import { paths, demoReadings, turn, packet, proposal, readings, actualPoint, type Turn } from '../src/pilot'
import type { Project } from '../src/storage'
import type { Latest } from '../src/benchPlan'
const p = { ...demoSession(), mode: 'demo' } as Project
const sample = (i: number, fault = false) => turn(p.steps[i], 'demo', demoReadings(p.steps[i], fault))
test('pilot isolates a power fault and requires a fresh confirmation', () => {
  const h = [sample(0), sample(1), sample(2, true)]
  assert.equal(h[2].readings.length, 4)
  assert.deepEqual(paths(p, '串口', h).allowed, [1])
  h.push(sample(1))
  assert.deepEqual(paths(p, '串口', h).allowed, [2])
  assert.equal(paths(p, '串口', [...h, sample(2, true)]).state, 'hold')
  assert.deepEqual(paths(p, '串口', [...h, sample(2)]).allowed, [3])
  assert.equal(paths(p, '过热', []).state, 'hold')
})
test('pilot requires functional acceptance and rejects invalid points', () => {
  const h: Turn[] = []
  for (let i = 0; i < p.steps.length; i++) {
    const route = paths(p, '启动', h)
    assert.equal(route.state, 'ready')
    h.push(sample(route.allowed[0]))
  }
  assert.equal(paths(p, '启动', h).state, 'verify')
  assert.equal(actualPoint(p, { ...p.steps[1], ground: p.steps[1].point }), false)
})
test('model cannot skip prerequisites or ignore latest evidence', () => {
  const h = [sample(0), sample(1)]
  const route = paths(p, '启动', h)
  assert.deepEqual(
    packet(p, '启动', h, route, false)
      .evidence.filter((x) => x.id.startsWith('S'))
      .map((x) => x.id),
    ['S3']
  )
  const review = {
    summary: '',
    order: ['S4'],
    claims: [{ title: '', why: '', refs: ['E2'], test: '' }],
    missing: [],
  }
  assert.throws(() => proposal(review, h, route))
  review.order = ['S3']
  assert.equal(proposal(review, h, route), 2)
  review.claims[0].refs = ['E1']
  assert.throws(() => proposal(review, h, route))
})
test('partial, demo and mismatched readings never become live samples', () => {
  const b = {
    job: {
      mode: 'live',
      status: 'success',
      events: [{ index: 0, event: 'complete', status: 'done', value: 4.92, at: 23 }],
    },
    rows: [{ index: 0, params: {}, key: 'measure_voltage', model: 'DM3068', unit: 'V' }],
    plan: {
      slots: [{ id: 'meter', model: 'DM3068' }],
      steps: [{ op: 'measure_voltage', slot: 'meter', params: {} }],
    },
  } as Latest
  assert.equal(readings(b, p.steps[1])[0].value, 4.92)
  assert.throws(() => readings(b, p.steps[0]))
  b.job.mode = 'demo'
  assert.throws(() => readings(b, p.steps[1]))
  b.job.mode = 'live'
  b.job.events = []
  assert.throws(() => readings(b, p.steps[1]))
})

import { choices, explainResult } from '../src/pilot'
test('AI can ask for one repeat but cannot reopen an upstream fault or power-off check', () => {
  const h = [sample(0)],
    next = () => choices(p, paths(p, '', h), h)
  assert.deepEqual(next().allowed, [1])
  h.push(sample(1))
  assert.deepEqual(next().allowed, [2, 1])
  const setup = explainResult(h[1])!
  assert.match(setup, /DP832 CH1/)
  assert.match(setup, /DS1054Z CH1/)
  h.push(sample(1))
  assert.deepEqual(next().allowed, [2])
  h.push(sample(2, true))
  assert.deepEqual(next().allowed, [1])
  h.push(sample(1))
  assert.deepEqual(next().allowed, [2])
})

import { powerEstimate } from '../src/pilot'
test('selected manuals are localized to the active point and stay out by default', () => {
  const h = [sample(0), sample(1), sample(2, true)]
  const board = { ...p, docs: [{ name: 'local.pdf', size: 88, pages: ['3V3 test TP3 reference'] }] }
  const route = paths(p, '', h)
  const sent = (docs: boolean) => packet(board, '', h, route, docs).evidence
  assert.ok(!sent(false).some((e) => e.text.includes('local.pdf')))
  assert.ok(sent(true).some((e) => e.text.includes('local.pdf · 第 1 页')))
  assert.match(powerEstimate(h[2]), /1.603 W/)
  h[2].readings[2].channel = 2
  assert.equal(powerEstimate(h[2]), '')
})

import { pilotPlan, blankRig } from '../src/pilot'
import type { Driver } from '../src/bench'
test('live plan binds measured quantities and correctly accounts for out-of-order completion', () => {
  const driver = (model: string, kind: string, keys: string[]) =>
    ({
      model,
      kind,
      channels: 4,
      ops: keys.map((key) => ({
        key,
        mode: 'query',
        unit: key === 'measure_current' ? 'A' : 'V',
        params: model === 'DM3068' ? {} : { channel: 1 },
      })),
    }) as Driver
  const drivers = [
    driver('DM3068', '数字万用表', ['measure_voltage']),
    driver('DP832', '直流电源', ['measure_voltage', 'measure_current']),
    driver('DS1054Z', '示波器', ['measure_vpp']),
  ]
  const slots = drivers.map((d) => ({
      id: d.model,
      name: d.model,
      model: d.model,
      address: 'offline-' + d.model,
    })),
    s = p.steps[2]
  const rig = {
    ...blankRig,
    meter: 'DM3068',
    source: 'DP832',
    scope: 'DS1054Z',
    powerChannel: 2,
    scopeChannel: 3,
  }
  const plan = pilotPlan(s, slots, drivers, rig)
  assert.deepEqual(
    plan.steps.map((t) => t.params.channel),
    [undefined, 2, 2, 3]
  )
  assert.throws(() => pilotPlan(s, slots, drivers, { ...rig, scopeChannel: 99 }))
  const rows = plan.steps.map((t, index) => ({
    index,
    key: t.op,
    model: t.slot,
    params: t.params,
    unit: index === 2 ? 'A' : 'V',
  }))
  const events = [2.84, 5.01, 0.32, 0.122]
    .map((value, index) => ({ event: 'complete', status: 'done', index, value, at: 100 + index }))
    .reverse()
  const b = { plan, rows, job: { mode: 'live', status: 'success', events } } as Latest
  const good = turn(s, 'openexp', readings(b, s))
  assert.equal(good.entry.verdict, '异常')
  assert.match(powerEstimate(good), /1.603 W/)
  rows[1].unit = 'A'
  assert.throws(() => readings(b, s))
  rows[1].unit = 'V'
  events.push(events[0])
  assert.throws(() => readings(b, s))
})
