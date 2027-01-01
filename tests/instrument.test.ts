import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry, type DeviceConfig } from '../src/model'
import { scaledLimits, numberLabel, position, readingScale, recentValues, stats } from '../src/instrument'

test('tolerance marker covers equal limits, endpoints and overloads', () => {
  assert.deepEqual(
    [-1, 0, 5, 10, 11].map((n) => position(n, [0, 10])),
    [2, 10, 50, 90, 98]
  )
  assert.deepEqual(
    [1, 2, 3].map((n) => position(n, [2, 2])),
    [0, 50, 100]
  )
  assert.equal(position(1e8, [0, 1]), 100)
})
test('automatic units preserve Hz precision and do not rescale manual input', () => {
  const s = demoSession().steps[4]
  const u = readingScale(s, false, 8000012)
  assert.equal(u.unit, 'MHz')
  assert.equal(scaledLimits(s, false, 8000012), '7.9992 – 8.0008 MHz')
  assert.equal(scaledLimits(s, true, 8000012), '7,999,200 – 8,000,800 Hz')
  assert.equal(numberLabel(8000012, u.scale, true), '8.000012')
  assert.equal(numberLabel(8000010, u.scale, true), '8.000010')
  assert.equal(numberLabel(8000000, u.scale, true), '8.000000')
  assert.equal(readingScale(s, true, 8000012).unit, 'Hz')
  assert.equal(numberLabel(1e-9, 1), '1.0000e-9')
})
test('measurement statistics exclude other steps, sources and scope channels', () => {
  const session = demoSession(),
    s = session.steps[4]
  const d: DeviceConfig = {
    mode: 'openexp',
    kind: 'scope',
    model: 'M',
    resource: 'X',
    quantities: ['frequency'],
    channel: 1,
    fault: false,
  }
  const rows = [
    makeEntry(s, 1, 'openexp', 'M · CH1'),
    makeEntry(s, 8, 'manual', 'M · CH1'),
    makeEntry(s, 10, 'openexp', 'M · CH2'),
    makeEntry(s, 3, 'openexp', 'M · CH1'),
    makeEntry(session.steps[2], 5, 'openexp', 'M · CH1'),
  ]
  assert.deepEqual(stats(recentValues(rows, s, d)), [1, 2, 3])
  assert.equal(stats([]), undefined)
})
