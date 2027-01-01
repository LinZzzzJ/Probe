import { z } from 'zod'
import type { Driver, Rack } from './bench'
const slot = z.object({ id: z.string().min(1).max(100), model: z.string().min(1).max(100) })
const step = z.object({
  id: z.string().min(1).max(100),
  slot: z.string().min(1).max(100),
  op: z.string().min(1).max(140),
  params: z.record(z.string(), z.unknown()),
  gate: z.tuple([z.number(), z.number()]).optional(),
})
const schema = z.object({
  format: z.literal('Probe.Bench.1'),
  slots: z.array(slot).min(1).max(32),
  steps: z.array(step).min(1).max(128),
})
export function portable(plan: Rack) {
  const used = new Set(plan.steps.map((s) => s.slot))
  const slots = plan.slots.filter((s) => used.has(s.id)).map(({ id, model }) => ({ id, model }))
  const result = schema.safeParse({ format: 'Probe.Bench.1', slots, steps: plan.steps })
  if (!result.success) throw Error('请先补全所有参数和停止条件。')
  return result.data
}
export function parsePlan(data: unknown, drivers: Driver[]): Rack {
  const file = schema.safeParse(data)
  if (!file.success) throw Error('请选择受支持的 Probe 方案或 openEXP 实验。')
  const { slots, steps } = file.data
  if (
    new Set(slots.map((s) => s.id)).size !== slots.length ||
    new Set(steps.map((s) => s.id)).size !== steps.length ||
    slots.some((s) => !drivers.some((d) => d.model === s.model))
  )
    throw Error('方案含有重复编号或本机不支持的仪器。')
  const devices = slots.map((s, i) => ({
    ...s,
    name: s.model + (slots.filter((x) => x.model === s.model).length > 1 ? ' · ' + (i + 1) : ''),
    address: '',
  }))
  for (const s of steps) {
    const model = slots.find((a) => a.id === s.slot)?.model
    const op = drivers.find((d) => d.model === model)?.ops.find((o) => o.key === s.op)
    if (!op || Object.keys(s.params).sort().join(',') !== Object.keys(op.params).sort().join(','))
      throw Error('操作或参数与本机驱动不匹配。')
  }
  return { slots: devices, steps }
}
