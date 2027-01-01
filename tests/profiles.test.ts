import test from 'node:test'
import assert from 'node:assert/strict'
import { assigned, assign, profileId, remember, presets, forget, cleanConfig } from '../src/profiles'
import { passages } from '../src/library'
test('different endpoints and models have separate session keys and no persistent secrets', () => {
  const db = new Map<string, string>()
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => db.get(k), setItem: (k: string, v: string) => db.set(k, v) },
  })
  const a = {
    provider: 'openai' as const,
    baseUrl: 'http://localhost:9000',
    model: 'a',
    apiKey: 'FAKE_TOKEN',
  }
  const b = { ...a, baseUrl: 'http://localhost:9001', apiKey: 'LOCAL_TOKEN' }
  remember(a)
  remember(b)
  assert.ok(![...db.values()].join('').includes('TOKEN'))
  assert.equal(presets(a)[1].apiKey, 'LOCAL_TOKEN')
  assign('vision', profileId(b))
  assert.equal(assigned('vision', a).apiKey, 'LOCAL_TOKEN')
  assert.equal(assigned('coach', a), a)
  assert.ok(![...db.values()].join('').includes('TOKEN'))
  forget(b)
  assert.equal(assigned('vision', a), a)
  assert.equal(presets(a).length, 1)
  assert.throws(() => cleanConfig({ ...a, baseUrl: 'https://example.org/?key=token' }))
})
test('Chinese and Latin retrieval ranks the matching section and preserves page number', () => {
  const docs = [{ name: 'guide', pages: ['3V3', 'noise '.repeat(200) + 'VREF 基准电压 3V3'], size: 32 }]
  const top = passages(docs, '如何检查基准电压 VREF 3V3', 1)[0]
  assert.equal(top.page, 2)
  assert.match(top.text, /VREF/)
})
