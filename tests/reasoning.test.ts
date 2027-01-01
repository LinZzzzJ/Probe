import test from 'node:test'
import assert from 'node:assert/strict'
import { collect, routed, triage } from '../src/reasoning'
import { demoSession, makeEntry } from '../src/model'
import type { Project } from '../src/storage'
const p = {
  ...demoSession(),
  mode: 'manual',
  id: 'test',
  updated: 1,
  docs: [{ name: 'chip.pdf', pages: ['a', '3V3 detail'], size: 3 }],
} as Project
test('review selects cited pages without attaching file objects or addresses', () => {
  const r = collect(p, '3V3', 'manual', 2.8)
  assert.ok(r.some((x) => x.text.includes('chip.pdf · 第 2 页')))
  assert.ok(r.every((x) => x.text.length <= 800))
  assert.equal(new Set(r.map((x) => x.id)).size, r.length)
})
test('only confirmed links route a failing supply to its compatible upstream step', () => {
  const steps = p.steps.map((s) => ({ ...s, next: undefined }))
  assert.equal(routed({ steps })[2].next, undefined)
  const q = {
    ...p,
    steps,
    links: [{ from: '5V_IN', to: '3V3', ref: 'U2' }],
    history: [makeEntry(steps[2], 2.8, 'manual', 'M')],
  }
  assert.equal(routed(q)[2].next, steps[1].title)
  assert.equal(triage(q, 'manual')[0].index, 1)
  assert.notEqual(triage(q, 'demo')[0].priority, 0)
})
