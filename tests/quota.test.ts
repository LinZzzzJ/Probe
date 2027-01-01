import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBudget, checkQuota, today } from '../src/quota'
import { usageId, type Log } from '../src/usage'
test('daily request quota counts failures, rolls over at local midnight', () => {
  const now = +new Date(2026, 0, 2, 0, 0, 1)
  const rows = today([{ when: now }, { when: now - 1200 }] as Log[], now)
  assert.equal(rows.length, 1)
  assert.throws(() => checkQuota({ calls: 1, usd: 0 }, rows, {}, 'model'))
  assert.throws(() => parseBudget({ calls: 2001, usd: 0 }))
  assert.throws(() => parseBudget({ calls: 0, usd: NaN }))
})
test('price caps stop before further calls and reject unpriced responses', () => {
  const row = {
    ok: true,
    model: 'test',
    host: 'host',
    provider: 'openai',
    usage: { input: 2000, output: 0 },
  } as Log
  const id = usageId(row),
    prices = { [id]: { input: 5, output: 2 } },
    cap = { calls: 0, usd: 0.01 }
  checkQuota(cap, [], prices, id)
  assert.throws(() => checkQuota(cap, [row], prices, id))
  assert.throws(() => checkQuota(cap, [], {}, id))
  assert.throws(() => checkQuota(cap, [{ ...row, usage: undefined }], prices, id))
  checkQuota({ calls: 0, usd: 0 }, [row], {}, id)
})
