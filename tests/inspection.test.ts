import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, type XY } from '../src/model'
import { inspectBoard } from '../src/inspection'
import { boardScale, detailView } from '../src/renderer'
test('hit selection uses projected pads on the visible side and distinguishes the schematic center', () => {
  const b = demoSession().board
  const i = inspectBoard(b),
    project = ({ x, y }: XY) => ({ x: 600 - 5 * x + 2 * y, y: 80 + 4 * x + 6 * y })
  const { x, y } = project({ x: 27.2, y: 16 })
  assert.equal(i.pick(x, y, 'top', project, true)?.point.ref, 'TP3')
  assert.equal(i.pick(x, y, 'bottom', project, true), undefined)
  const ic = project({ x: 46, y: 27 })
  assert.equal(i.pick(ic.x, ic.y, 'top', project, true)?.point.component, true)
  assert.equal(i.pick(ic.x, ic.y, 'top', project, false), undefined)
})
test('detail view centers a pad on both faces after a resize', () => {
  const b = demoSession().board
  for (const side of ['top', 'bottom'] as const) {
    const p = { ...demoSession().steps[2].point, side }
    for (const w of [320, 1024]) {
      const v = detailView(b, p, w, 640, true),
        factor = boardScale(b, w, 640) * v.zoom
      assert.ok(Math.abs(v.dx + (p.x - b.width / 2) * factor * (side === 'top' ? 1 : -1)) < 0.001)
      assert.ok(Math.abs(v.dy + (p.y - b.height / 2) * factor) < 0.001)
      assert.ok(v.zoom > 1)
    }
  }
})
