import test from 'node:test'
import assert from 'node:assert/strict'
import { pack, unpack } from '../src/archive'
import { demoSession } from '../src/model'
const p = {
  ...demoSession(),
  mode: 'openexp' as const,
  updated: 2,
  id: 'old',
  pending: ['old'],
  apiKey: 'NEVER_EXPORT_THIS',
  file: new File(['example'], 'demo.stl'),
  photo: { file: new File(['data'], 'p.png', { type: 'image/png' }), corners: Array(4).fill({ x: 0, y: 0 }) },
}
test('preserve the sign-off boundary and reject future measurement ranges', async () => {
  const mission = {
    goal: '首次调板',
    mode: p.mode,
    start: 0,
    end: p.history.length,
    active: false,
    proof: '完成',
    order: p.steps.map((s) => s.id),
  }
  const result = await unpack(await pack({ ...p, mission }))
  assert.equal(result.mission?.end, p.history.length)
  await assert.rejects(pack({ ...p, mission: { ...mission, end: mission.end + 1 } }))
})
test('recover portable rounds with separate identity, no credentials, device or active sequence', async () => {
  const blob = await pack(p)
  assert.equal((await blob.text()).includes(p.apiKey), false)
  const q = await unpack(blob)
  assert.deepEqual(q.history, JSON.parse(JSON.stringify(p.history)))
  assert.equal(q.mode, 'manual')
  assert.notEqual(q.id, p.id)
  assert.equal(q.pending, undefined)
  assert.equal(await q.photo?.file.text(), 'data')
  assert.equal(await q.file?.text(), 'example')
})
test('reject damaged data or invalid local verdicts', async () => {
  const blob = await pack(p)
  await assert.rejects(unpack(blob.slice(0, -1)), /校验/)
  await assert.rejects(pack({ ...p, history: [{ ...p.history[0], value: -2 }] }), /工程数据/)
  await assert.rejects(pack({ ...p, current: 2500 }), /步骤/)
})
