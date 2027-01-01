import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoSession } from '../src/model'
import { turn, demoReadings } from '../src/pilot'
import { scriptFor } from '../src/narration'
test('spoken guidance separates the previous reading and the next probe location', () => {
  const [off, input, rail] = demoSession().steps
  const line = scriptFor(input, turn(rail, 'demo', demoReadings(rail, true)), '回查输入', true)
  assert.match(line, /模拟演练.*2.84.*异常.*回查输入.*数字万用表.*TP1.*TP2.*4.75 到 5.25/)
  assert.match(scriptFor(off, undefined, '', false), /断电放电.*欧姆/)
  assert.match(scriptFor({ ...off, range: undefined }, undefined, '', false), /缺少参考端或判据/)
})
