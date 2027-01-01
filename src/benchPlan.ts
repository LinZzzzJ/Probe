import type { Driver, Op, Slot, Rack, BenchStep } from './bench'
export type BenchMode = 'demo' | 'live'
export type StationRow = {
  key: string
  model: string
  label: string
  unit: string
  address: string
  index: number
  sensitive: boolean
  params: Record<string, unknown>
  commands: string[]
  gate?: number[]
}
export type Preview = { rows: StationRow[]; ticket: string; mode: BenchMode }
export type Tick = {
  event: 'start' | 'complete' | 'ready'
  index: number
  status?: 'done' | 'limit'
  at?: number
  label?: string
  value?: number | null
  detail?: string
  us?: number
  folder?: string
}
export type Latest = { plan: Rack; rows: StationRow[]; job: Job }
export type Job = {
  started?: number
  job: string
  events: Tick[]
  status: string
  mode: BenchMode
  message: string
  stopping: boolean
}
export function append(plan: Rack, slot: Slot, op: Op) {
  return {
    ...plan,
    steps: [
      ...plan.steps,
      { id: crypto.randomUUID(), slot: slot.id, op: op.key, params: structuredClone(op.params) },
    ],
  }
}
export function describe(plan: Rack, drivers: Driver[], step: BenchStep) {
  const slot = plan.slots.find((s) => s.id === step.slot)
  const d = drivers.find((d) => d.model === slot?.model)
  return { slot, d, op: d?.ops.find((o) => o.key === step.op) }
}
export function moveStep(steps: BenchStep[], at: number, by: number) {
  const next = [...steps]
  if (at + by >= 0 && at + by < steps.length) {
    const [row] = next.splice(at, 1)
    next.splice(at + by, 0, row)
  }
  return next
}
export function examplePlan(drivers: Driver[]) {
  let plan: Rack = { slots: [], steps: [] }
  for (const [model, key] of [
    ['DP832', 'measure_voltage'],
    ['DM3068', 'measure_voltage'],
    ['DS1054Z', 'measure_vpp'],
  ]) {
    const op = drivers.find((d) => d.model === model)?.ops.find((o) => o.key === key)
    if (!op) continue
    const slot = { name: model, model, address: '', id: crypto.randomUUID() }
    plan = append({ ...plan, slots: [...plan.slots, slot] }, slot, op)
  }
  return plan
}
export function hint(params: Record<string, unknown>) {
  return Object.entries(params)
    .map(
      ([k, v]) =>
        (k === 'channel' ? 'CH' : k + ' ') + (typeof v === 'object' ? (v === null ? '待填写' : '…') : v)
    )
    .join('　')
}
export function resultLabel(r: StationRow, t?: Tick) {
  if (!t) return '等待'
  if (t.event === 'start') return '执行中'
  if (typeof t.value === 'number') return Number(t.value.toPrecision(8)) + ' ' + r.unit
  if (t.label) return t.label
  return t.detail === 'null' ? '已返回' : (t.detail || '已返回').replace(/^"|"$/g, '').slice(0, 44)
}
