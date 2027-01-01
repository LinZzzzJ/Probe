import { measurementName, units, type Step, type DeviceConfig, type RecordEntry } from './model'

export function recentValues(history: RecordEntry[], step: Step, device: DeviceConfig) {
  const result: number[] = []
  for (let i = history.length - 1; i >= 0 && result.length < 80; i--) {
    const r = history[i]
    if (
      r.step.id === step.id &&
      r.step.quantity === step.quantity &&
      r.mode === device.mode &&
      (device.mode !== 'openexp' || r.device === measurementName(step, device)) &&
      Number.isFinite(r.value)
    )
      result.push(r.value)
  }
  return result.reverse()
}
export function stats(values: number[]) {
  if (!values.length) return
  return [Math.min(...values), values.reduce((sum, v) => sum + v / values.length, 0), Math.max(...values)]
}
export function position(value: number, range: [number, number]) {
  const [lo, hi] = range
  if (lo === hi) return value === lo ? 50 : value < lo ? 0 : 100
  return Math.max(0, Math.min(100, 10 + 80 * ((value - lo) / (hi - lo))))
}
export function readingScale(step: Step, manual: boolean, value?: number) {
  const unit = units(step)
  const n = Math.abs(value ?? step.range?.[0] ?? 0)
  const scale = manual || unit === 'V' ? 1 : n >= 1e6 ? 1e6 : n >= 1e3 ? 1e3 : 1
  return { scale, unit: (scale === 1e6 ? 'M' : scale === 1000 ? 'k' : '') + unit }
}
export function scaledLimits(step: Step, manual: boolean, value?: number) {
  if (!step.range) return '未设范围'
  const { unit, scale } = readingScale(step, manual, value)
  return step.range.map((n) => numberLabel(n, scale)).join(' – ') + ' ' + unit
}
export function numberLabel(raw: number, scale: number, simulation = false) {
  const n = raw / scale
  if (!Number.isFinite(n)) return '—'
  if ((n !== 0 && Math.abs(n) < 0.000001) || Math.abs(n) >= 1e8) return n.toExponential(4)
  return n.toLocaleString('en-US', {
    minimumFractionDigits: simulation && Math.abs(n) < 100 ? (scale === 1e6 ? 6 : 3) : 0,
    maximumFractionDigits: simulation ? (scale === 1e6 ? 6 : 3) : 8,
  })
}
