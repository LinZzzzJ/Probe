import test from 'node:test'
import assert from 'node:assert/strict'
import { atlas, functionOf, netEvidence } from '../src/atlas'
import { demoSession } from '../src/model'
test('circuit graph resolves actual pad neighbors and classifies bootstrap signals ahead of clock', () => {
  const p = { ...demoSession(), mode: 'demo' as const, id: 'a', updated: 1 }
  const a = atlas(p, 'demo')
  assert.equal(functionOf('U1/SWCLK'), '下载与启动')
  assert.equal(functionOf('NRST'), '复位')
  assert.ok(netEvidence(a, 'U1').some((e) => e.text.includes('TP3')))
  assert.equal(netEvidence(a, 'NONE').length, 0)
  assert.deepEqual(a.parents('3V3'), [])
  assert.equal(a.nets.find((n) => n.name === '5V_IN')?.status, '已测通过')
  assert.equal(atlas(p, 'manual').nets.find((n) => n.name === '5V_IN')?.status, '待测')
})
