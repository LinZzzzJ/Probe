import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSession, makeEntry, type DeviceConfig } from '../src/model'
import { deviation, previousFault, measurementContext, nextCheck } from '../src/diagnostics'

const { steps } = demoSession(),
  power = steps[2]
const device: DeviceConfig = {
  mode: 'openexp',
  kind: 'meter',
  model: 'M',
  resource: 'PRIVATE ADDRESS',
  quantities: ['dc_voltage'],
  channel: 1,
  fault: false,
}
test('signed deviations reference the violated limit, not the nominal voltage', () => {
  assert.equal(deviation(power, 2.81), '低于下限 325 mV')
  assert.equal(deviation(power, 3.5), '高于上限 35 mV')
  assert.equal(deviation(power, 3.135), undefined)
  assert.equal(deviation({ ...power, range: undefined }, 0), undefined)
  assert.equal(nextCheck(power, steps)?.point.ref, 'TP2')
})
test('previous hardware failures keep their provenance and never cross sources', () => {
  const previous = makeEntry(power, 2.8, 'openexp', 'M')
  assert.equal(previousFault(power, previous, device), 2.8)
  assert.equal(previousFault(power, previous, { ...device, model: 'other' }), undefined)
  assert.equal(previousFault(power, previous, { ...device, mode: 'manual' }), undefined)
  const context = measurementContext(power, previous.value, device, true)
  assert.equal(context.source, 'openEXP · 上次记录')
  assert.equal(context.status, '异常')
  assert.ok(!JSON.stringify(context).includes('PRIVATE ADDRESS'))
})
