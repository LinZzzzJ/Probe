import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoSession } from '../src/model'
import { memories, similar, importCase, shareCase, recallTopic } from '../src/memory'
test('retrieve verified cases and keep imported cases distinct without identifiers', () => {
  const p = {
    ...demoSession(),
    mode: 'demo' as const,
    id: 'private',
    updated: 1,
    repairs: ['未解决', '复测通过'].map((state) => ({
      issue: '主控无法下载程序',
      point: 'TP4',
      serial: 'PRIVATE',
      when: 'today',
      action: 'repair',
      state,
    })),
  }
  const rows = memories(p)
  assert.equal(rows.length, 1)
  assert.equal(similar(rows, '下载失败').length, 1)
  assert.equal(similar(rows, '无关').length, 0)
  assert.doesNotMatch(shareCase(rows[0]), /PRIVATE|STM32/)
  assert.match(importCase(shareCase(rows[0])).origin, /外部/)
  assert.throws(() => importCase('{}'))
  assert.equal(recallTopic(rows[0], 'test').task, 'recall')
})
