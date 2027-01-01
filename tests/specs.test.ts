import test from 'node:test'
import assert from 'node:assert/strict'
import { specRange } from '../src/specs'
import { demoSession } from '../src/model'
test('spec drafts require a literal, unique, compatible operating range', () => {
  const s = demoSession().steps[2],
    quote = 'VDD 3100 – 3500 mV',
    row = { quote, kind: '推荐工作条件', ref: 'E1', condition: 'VDD', pin: '1' }
  const src = { text: 'Recommended operating conditions ' + quote, name: 'chip.pdf', page: 1, score: 3 }
  assert.deepEqual(specRange(row, src, s), [3.1, 3.5])
  for (const t of ['Absolute Maximum Ratings', 'typical', '最大额定'])
    assert.equal(specRange(row, { ...src, text: src.text + t }, s), undefined)
  assert.equal(specRange(row, src, demoSession().steps[4]), undefined)
  assert.equal(specRange({ ...row, quote: '1 - 5 V' }, src, s), undefined)
  assert.equal(specRange({ ...row, kind: '典型值' }, src, s), undefined)
})
