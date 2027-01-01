import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  demoSession,
  makeEntry,
  judge,
  latest,
  csv,
  suggest,
  padPoints,
  componentLocation,
  samePoint,
  allPoints,
  requiresScope,
  compatible,
  type DeviceConfig,
} from '../src/model'
import { loadMechanical, obstruction } from '../src/mechanical'
import { Group } from 'three'
test('acceptance includes limits but never infers a tolerance', () => {
  const step = demoSession().steps[2]
  assert.equal(judge(step, 3.135), '通过')
  assert.equal(judge(step, 3.465), '通过')
  assert.equal(judge(step, 3.47), '异常')
  assert.equal(judge(step, 0), '异常')
  assert.equal(judge(step, NaN), '待确认')
  assert.equal(judge({ ...step, range: undefined }, 3.3), '待确认')
})
test('test pad chosen before a chip pin, each net measured once, clock on buffer only', () => {
  const demo = demoSession(),
    steps = suggest(demo.board)
  assert.equal(steps[0].point.ref, 'TP2')
  assert.equal(steps.find((s) => s.point.net === '3V3')?.point.ref, 'TP3')
  assert.equal(steps.find((s) => s.point.net === 'MCO')?.quantity, 'frequency')
  assert.equal(
    steps.find((s) => s.point.net === 'OSC_IN'),
    undefined
  )
  assert.equal(new Set(steps.map((s) => s.point.net)).size, steps.length)
  assert(steps.every((s) => s.ground?.ref === 'TP1' && !s.range))
})
test('no GND net leaves the reference unresolved', () => {
  const { board } = demoSession()
  board.components.forEach((c) => (c.pads = c.pads.filter((p) => p.net !== 'GND')))
  assert(suggest(board).every((s) => !s.ground))
})
test('dual-sided pads cannot be confused with a body or the opposite face', () => {
  const { board } = demoSession(),
    c = board.components[0]
  c.pads[0].side = 'bottom'
  const p = padPoints(c)[0]
  assert.equal(p.side, 'bottom')
  assert.equal(samePoint(p, { ...p, side: 'top' }), false)
  assert.equal(samePoint(p, componentLocation(c)), false)
  assert.equal(samePoint(p, allPoints(board)[0]), true)
})
test('same step can be retested without overwriting the evidence', () => {
  const session = demoSession(),
    step = session.steps[2]
  session.history.push(makeEntry(step, 1.82, 'manual', '手工'), makeEntry(step, 3.28, 'openexp', '仪表'))
  assert.equal(latest(session.history, step)?.verdict, '通过')
  session.board.name = '=unsafe,formula'
  const out = csv(session)
  assert(out.includes('1.82') && out.includes('异常') && out.includes('3.28') && out.includes('openEXP'))
  assert(out.includes("'=unsafe,formula"))
  const scoped = csv(session, { goal: '首次调板', proof: '=验收' })
  assert.match(scoped, /功能验收/)
  assert.ok(scoped.includes("'=验收"))
  assert.doesNotMatch(out, /功能验收/)
})
test('instrument compatibility and high-frequency step', () => {
  const steps = demoSession().steps
  const meter: DeviceConfig = {
    mode: 'openexp',
    kind: 'meter',
    model: 'DM3068',
    resource: '',
    fault: false,
    channel: 1,
    quantities: ['dc_voltage', 'resistance', 'frequency'],
  }
  assert(requiresScope(steps[4]))
  assert(!compatible(steps[4], meter))
  assert(compatible(steps[2], meter))
  const scope: DeviceConfig = {
    ...meter,
    kind: 'scope',
    model: 'DS1054Z',
    quantities: ['frequency', 'peak_to_peak'],
  }
  assert(!compatible(steps[2], scope))
  assert(compatible(steps[4], scope))
})
test('example cover obstructs TP3 only, rotating the camera preserves distance', async () => {
  const shell = await loadMechanical(new File([new Uint8Array(readFileSync('examples/Lid.stl'))], 'Lid.stl'))
  const parent = new Group()
  parent.add(shell)
  parent.rotation.set(-0.55, 0.12, 0.05)
  const { steps } = demoSession()
  const test = (p: (typeof steps)[0]['point']) => obstruction(shell, p.x - 43, 28 - p.y, p.side)
  assert.equal(test(steps[1].point), null)
  assert.equal(test(steps[2].ground!), null)
  assert(Math.abs(test(steps[2].point)! - 9.2) < 0.01)
  shell.position.z = 2
  assert(Math.abs(test(steps[2].point)! - 11.2) < 0.01)
})
