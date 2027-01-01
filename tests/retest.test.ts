import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry } from '../src/model'
import { repeatability, additional, journal } from '../src/retest'
import { collect, type Investigation } from '../src/reasoning'
const p = { ...demoSession(), id: 'a', updated: 0, mode: 'manual' as const }
const s = p.steps[2]
p.history = [1, 2, 3].map((v) => makeEntry(s, v, 'manual', 'same'))
test('repeatability uses a sample deviation and filters device, mode, setup, point and range', () => {
  const mixed = [
    { ...p.history[0], device: 'other' },
    { ...p.history[0], setup: 'B' },
    makeEntry(s, 8, 'demo', 'same'),
    makeEntry({ ...s, range: [1, 3] }, 1, 'manual', 'same'),
    makeEntry({ ...s, point: { ...s.point, x: 2 } }, 1, 'manual', 'same'),
  ]
  const r = repeatability({ ...p, history: [...mixed, ...p.history] }, 'manual')!
  assert.equal(r.n, 3)
  assert.equal(r.mean, 2)
  assert.equal(r.sd, 1)
  assert.equal(r.span, 2)
  assert.equal(r.sem, 1 / Math.sqrt(3))
  assert.equal(repeatability(p, 'demo'), undefined)
  assert.equal(repeatability({ ...p, history: [p.history[0]] }, 'manual'), undefined)
})
test('follow-up requests use a bounded suffix, separate prior and immutable evidence for export', () => {
  const r: Investigation = {
    recordCount: 2,
    steps: [],
    when: 't',
    model: 'm',
    question: 'q',
    evidence: [],
    study: { summary: 'check', claims: [], order: [], missing: [] },
  }
  const a = additional(p, r)
  assert.equal(a.length, 1)
  assert.ok(a[0].text.includes('3 V'))
  assert.equal(additional({ ...p, history: Array(50).fill(p.history[0]) }, r).length, 24)
  assert.equal(additional(p, { ...r, recordCount: undefined }).length, 0)
  assert.ok(journal({ ...r, evidence: a }).includes(a[0].text))
  assert.ok(!collect(p, '', 'manual').some((x) => x.group === '测试项' && x.text.includes('最近 ')))
})
