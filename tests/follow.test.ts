import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry } from '../src/model'
import { agenda } from '../src/mission'
import { checkAnswer, consent, applies, followRequest, followLimit } from '../src/follow'
const config = {
  baseUrl: 'http://localhost:8747',
  provider: 'openai' as const,
  apiKey: 'PRIVATE',
  model: 'test',
}
const p = { ...demoSession(), id: 'p', mode: 'demo' as const, updated: 1 }
const m = { goal: '首次调板', active: true, start: p.history.length, mode: p.mode, order: agenda(p, '') }
test('no silent enrollment or reuse after model, project, plan, source or task changes', () => {
  assert.equal(consent(p, m, config, false), undefined)
  const x = consent(p, m, config, true)!
  assert.equal(x.left, followLimit)
  const active = { ...p, mission: m }
  assert.equal(applies(x, active, config), true)
  for (const a of [
    { id: 'other' },
    { mode: 'manual' as const },
    { steps: [...p.steps] },
    { mission: { ...m, goal: 'new' } },
  ])
    assert.equal(applies(x, { ...active, ...a }, config), false)
  assert.equal(applies(x, active, { ...config, model: 'other' }), false)
  assert.doesNotMatch(JSON.stringify(x), /PRIVATE/)
})
test('automatic coaching excludes notes, attachments, serials, older sessions and meter identity', () => {
  const row = { ...makeEntry(p.steps[0], 10, 'demo', 'PRIVATE'), instrumentId: 'PRIVATE', setup: 'PRIVATE' }
  const a = {
    ...p,
    steps: p.steps.map((s) => ({ ...s, note: 'PRIVATE', basis: 'PRIVATE' })),
    history: [
      ...p.history,
      { ...row, when: 'PRIVATE' },
      { ...row, mode: 'manual' as const, when: 'PRIVATE' },
      row,
    ],
  }
  const q = followRequest(a, { ...m, start: m.start + 1 })
  assert.equal(q.evidence.filter((x) => x.group === '本轮记录').length, 1)
  assert.doesNotMatch(JSON.stringify(q), /PRIVATE/)
  assert.match(q.question, /E1/)
  const claim = { title: 'test', why: 'test', refs: ['E1'], test: 'S1' }
  const study = { claims: [claim], summary: '', order: [], missing: [] }
  assert.doesNotThrow(() => checkAnswer(study, q.evidence, 'S1'))
  assert.throws(() => checkAnswer(study, q.evidence, 'S2'))
  assert.throws(() => checkAnswer({ ...study, claims: [{ ...claim, refs: ['S1'] }] }, q.evidence, 'S1'))
})
