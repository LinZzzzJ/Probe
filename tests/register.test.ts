import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from '../src/register'
test('photo registration reproduces corners and rejects crossed or reversed selections', () => {
  const a = [
    { x: 0.1, y: 0.2 },
    { x: 0.9, y: 0.1 },
    { x: 0.7, y: 0.95 },
    { x: 0.2, y: 0.8 },
  ]
  const f = register(a)!
  for (const [i, b] of [f(0, 0), f(1, 0), f(1, 1), f(0, 1)].entries())
    assert.ok(Math.hypot(b.x - a[i].x, b.y - a[i].y) < 1e-10)
  assert.equal(register([...a].reverse()), undefined)
  assert.equal(register([a[0], a[2], a[1], a[3]]), undefined)
})
