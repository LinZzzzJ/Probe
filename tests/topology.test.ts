import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession } from '../src/model'
import { connect, graph, upstream } from '../src/topology'
test('no inferred power dependency becomes fact without review', () => {
  const g = graph(demoSession().board)
  assert.deepEqual(g.candidate, [{ ref: 'U2', from: '5V_IN', to: '3V3' }])
  assert.deepEqual(g.links, [])
  const links = connect([], g.candidate[0], g.info)
  assert.deepEqual(upstream('3V3', links), ['5V_IN'])
  assert.throws(() => connect(links, { ref: 'U2', from: '3V3', to: '5V_IN' }, g.info))
  assert.throws(() => connect(links, { ref: 'U2', from: 'GND', to: 'MISSING' }, g.info))
})
test('all upstream branches resolve once', () => {
  const links = [
    ['A', 'B'],
    ['B', 'C'],
    ['A', 'C'],
    ['D', 'B'],
  ].map(([from, to]) => ({ from, to, ref: 'P' }))
  assert.deepEqual(upstream('C', links), ['B', 'A', 'D'])
})
