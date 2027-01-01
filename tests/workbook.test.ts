import test from 'node:test'
import assert from 'node:assert/strict'
import { workbook } from '../src/workbook'
import { unzipSync, strFromU8 } from 'fflate'
import { demoSession } from '../src/model'
import { demoReadings, turn, savedRound } from '../src/pilot'
import { pack, unpack } from '../src/archive'
import type { Project } from '../src/storage'
function fixture() {
  const p = { ...demoSession(), mode: 'demo', id: 'test', updated: 0 } as Project
  p.mission = {
    guided: true,
    order: p.steps.map((s) => s.id),
    mode: 'demo',
    start: 0,
    end: 3,
    goal: '调试',
    active: false,
  }
  p.history = p.steps.slice(0, 3).map((s) => {
    const t = turn(s, 'demo', demoReadings(s, true))
    return { ...t.entry, capture: { readings: t.readings } }
  })
  return p
}
test('xlsx contains raw numeric values, separate auxiliary traces, no formula cells', () => {
  const p = fixture()
  p.board.name = '=1+1 <&>'
  const z = unzipSync(workbook(p, p.history, p.mission))
  const data = [1, 2, 3].map((i) => strFromU8(z['xl/worksheets/sheet' + i + '.xml']))
  assert.match(data[0], /=1\+1 &lt;&amp;&gt;/)
  assert.ok(!data.join('').includes('<f>'))
  assert.match(data[1], /<v>2.84<\/v>/)
  assert.match(data[2], /DP832/)
  assert.equal(data[2].match(/<row /g)?.length, 10)
})
test('archives preserve grounded readings and restored rounds never reactivate hardware', async () => {
  const p = fixture(),
    q = await unpack(await pack(p))
  assert.equal(savedRound(q)?.length, 3)
  assert.equal(q.mission?.active, false)
  q.steps[2].range = [2, 5]
  assert.equal(savedRound(q), undefined)
  p.history[1].capture!.readings[0].value = 42
  await assert.rejects(pack(p))
})
