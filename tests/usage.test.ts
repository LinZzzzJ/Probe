import { test } from 'node:test'
import assert from 'node:assert/strict'
import { logRow, usageId, totals } from '../src/usage'
const request = {
  provider: 'openai',
  action: 'review',
  task: 'plan',
  model: 'local',
  baseUrl: 'https://demo.test/private',
  apiKey: 'PRIVATE',
  question: 'SENSITIVE',
}
test('usage omits secrets, prompts and endpoint paths', () => {
  const row = logRow(request, 30, true, { input: 23, output: 1, cached: 4, creation: 0 })
  assert.doesNotMatch(JSON.stringify(row), /PRIVATE|SENSITIVE|private/)
  assert.equal(row.task, '测试规划')
})
test('unspecified cost and missing token counters remain distinct from zero', () => {
  const row = logRow(request, 30, true, { input: 1000, output: 100, cached: 0, creation: 0 })
  const err = logRow(request, 60, false, undefined)
  const t = totals([row, err], { [usageId(row)]: { input: 1, output: 3 } })
  assert.equal(t.usd, 0.0013)
  assert.equal(t.known, 1)
  assert.equal(t.billed, 1)
  assert.equal(t.errors, 1)
  assert.equal(totals([row], {}).billed, 0)
})
