import {
  type Step,
  type DeviceConfig,
  type RecordEntry,
  limits,
  measurementName,
  measures,
  sources,
  judge,
  pointName,
  pretty,
  units,
} from './model'
import { stepTitle } from './labels'

export function deviation(step: Step, value?: number) {
  if (value === undefined || !step.range || !Number.isFinite(value)) return
  const [lo, hi] = step.range
  if (value >= lo && value <= hi) return
  const delta = Math.abs(value - (value < lo ? lo : hi))
  const unit = units(step)
  const milli = unit === 'V' && delta < 1
  const n = milli ? delta * 1000 : delta
  const label = n < 1e-6 ? n.toExponential(3) : pretty(+n.toPrecision(8))
  return (value < lo ? '低于下限 ' : '高于上限 ') + label + ' ' + (milli ? 'mV' : unit)
}

export function previousFault(step: Step | undefined, row: RecordEntry | undefined, device: DeviceConfig) {
  if (
    !step ||
    !row ||
    row.step.id !== step.id ||
    row.verdict !== '异常' ||
    row.mode !== device.mode ||
    device.mode !== 'openexp' ||
    row.device !== measurementName(step, device)
  )
    return
  return row.value
}
export function measurementContext(
  step: Step | undefined,
  value: number | undefined,
  device: DeviceConfig,
  previous = false
) {
  if (!step) return {}
  return {
    step: stepTitle(step),
    module: step.group,
    point: step.point.ref,
    reference: pointName(step.ground),
    net: step.point.net,
    instrument: measurementName(step, device),
    mode: measures[step.quantity].label,
    expected: limits(step),
    value,
    unit: units(step),
    status: value === undefined ? '未测量' : judge(step, value),
    source: sources[device.mode] + (previous ? ' · 上次记录' : ''),
    notes: [step.note, step.basis].filter(Boolean).join(' '),
  }
}
export function nextCheck(step: Step, steps: Step[]) {
  if (!step.next) return
  const i = steps.findIndex((other) => other !== step && other.title === step.next)
  if (i < 0) return
  return { index: i, title: stepTitle(steps[i]), point: steps[i].point }
}
