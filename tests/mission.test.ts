import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry } from '../src/model'
import { decide, agenda, coachEvidence, roundHistory } from '../src/mission'
const p = { ...demoSession(), id: 'm', updated: 1, mode: 'demo' as const }
const m = { goal: '无法下载', start: 2, active: true, mode: p.mode, order: agenda(p, '无法下载') }
test('a new mission isolates older results and enforces prerequisite order', () => {
  assert.equal(decide(p, m).index, 0)
  assert.equal(roundHistory({ ...p, mission: m }).length, 0)
  assert.equal(roundHistory(p).length, p.history.length)
  assert.deepEqual(
    agenda(p, '串口', [p.steps[2].id]).slice(0, 3),
    p.steps.slice(0, 3).map((t) => t.id)
  )
  assert.equal(coachEvidence(p, m).filter((x) => x.group === '本轮记录').length, 0)
  assert.equal(decide(p, { ...m, goal: '冒烟' }).state, 'pause')
})
test('failing output routes to upstream then to original, repeated failure suspends', () => {
  const r = (i: number, v?: number) => makeEntry(p.steps[i], v ?? p.steps[i].sample!, 'demo', 'm')
  const h = [...p.history, r(0), r(1), r(2, 1.8)]
  assert.equal(decide({ ...p, history: h }, m).index, 1)
  h.push(r(1))
  assert.equal(decide({ ...p, history: h }, m).index, 2)
  h.push(r(2, 1.8))
  assert.equal(decide({ ...p, history: h }, m).state, 'pause')
  assert.equal(decide({ ...p, history: [...p.history, ...p.steps.map((_, i) => r(i))] }, m).state, 'verify')
})
