import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession } from '../src/model'
import { advance, simulate, parseBatch } from '../src/sequence'
const { steps } = demoSession(),
  q = steps.map((s) => s.id)
test('sequence halts at faults, follows the chosen order and finishes on the last item', () => {
  const rows = simulate(steps, true)
  assert.equal(rows.length, 3)
  assert.equal(advance(q.slice(2), rows[2], steps)?.state, 'pause')
  assert.equal(advance([q[1], q[5]], rows[1], steps)?.index, 5)
  assert.equal(advance([q[1]], rows[1], steps)?.state, 'done')
  assert.equal(advance(q, rows[1], steps), undefined)
})
test('bulk import checks every index, unit and numeric value before returning a round', () => {
  const csv = 'step,value,unit\n3,2.8,V\n'
  assert.equal(parseBatch(csv, steps)[0].verdict, '异常')
  for (const row of ['99,0,V', '4,0,Hz', '3,NaN,V', '2,,V', '1,2,V', '2,0x10,V'])
    assert.throws(() => parseBatch(csv + row, steps))
})
import { proposed } from '../src/sequence'
import type { Investigation } from '../src/reasoning'
test('saved AI sequence must reference provided evidence and unmodified steps', () => {
  const rec: Investigation = {
    steps: q,
    model: 'local',
    question: 'test',
    when: 'now',
    study: { order: ['S3', 'S1'], summary: '', claims: [], missing: [] },
    evidence: ['S1', 'S3'].map((id) => ({ id, text: id, group: '测试项' })),
  }
  assert.deepEqual(proposed(rec, steps), [q[2], q[0]])
  for (const order of [['S1', 'S1'], ['S2'], ['S03'], ['E1']])
    assert.throws(() => proposed({ ...rec, study: { ...rec.study, order } }, steps))
  assert.throws(() =>
    proposed(
      rec,
      steps.map((s, i) => (i === 2 ? { ...s, id: 'edited' } : s))
    )
  )
})
