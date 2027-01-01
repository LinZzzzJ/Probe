import type { Rack, Driver, Op, BenchStep } from './bench'
import { type StationRow, type Job, describe } from './benchPlan'
import { type Step, pointName, limits, measures } from './model'
import type { Study } from './reasoning'

export type Offer = { id: string; text: string; slot: string; op: Op; params: Op['params'] }
type Fact = { id: string; text: string }
export type RunData = { rows: StationRow[]; job: Job }
const target: [RegExp, RegExp][] = [
  [/纹波|峰峰|噪声|vpp|ripple/i, /vpp|sample_rate|coupling|probe/],
  [/频率|时钟|周期|pwm|频偏|clock/i, /frequency|period|duty|trigger|sample_rate/],
  [/压降|供电|电源|电压|启动|voltage/i, /measure_voltage|measure_vpp|^mode$|ovp_trip/],
  [/功耗|功率|电流|限流|负载|current/i, /measure_current|measure_power|ocp_trip|^mode$/],
  [/边沿|上升|下降|过冲/, /rise|fall|vmax|vmin/],
  [/交流|有效值|rms/i, /rms|ac_voltage/],
  [/连接|识别|标识/, /idn|identify/],
]
export function permitted(o: Op) {
  if (o.mode === 'query') return !o.key.startsWith('set_')
  if (
    o.mode === 'choice' &&
    o.key.startsWith('measure_') &&
    o.label.startsWith('读取已有测量') &&
    o.choices?.length &&
    o.choices.every((x) => /^[1-8]$/.test(x))
  )
    return true
  if (
    o.mode === 'native' &&
    /^(bdm64et|det)\.read_(mts_temperatures|adc_voltages|ina219|sgm90508_adc|firmware_versions)$/.test(o.key)
  )
    return true
  return (
    o.mode === 'native' &&
    !o.sensitive &&
    /^[a-z0-9]+\.(identify|query_\w+|get_\w+|measure(_\w+)?|estimate_power)$/.test(o.key)
  )
}
function rank(key: string, goal: string) {
  let score = 0
  if (/measure_voltage$|measure_vpp$|^dps.measure$/.test(key)) score = 30
  else if (/measure_frequency$|measure_current$|^frequency$/.test(key)) score = 20
  else if (/measure_|^output$|^config$|^mode$|amplitude|^trigger$/.test(key)) score = 10
  for (const [test, match] of target) if (test.test(goal) && match.test(key)) score += 36
  return score
}
function ch(params: Op['params']) {
  return typeof params.channel === 'number' ? ' · CH' + params.channel : ''
}
export function offers(
  plan: Rack,
  drivers: Driver[],
  goal: string,
  channels: Record<string, number>,
  enabled: string[]
) {
  const lists = plan.slots.map((s, i) => {
    const d = drivers.find((d) => d.model === s.model)
    if (!d || !enabled.includes(s.id)) return []
    const existing = plan.steps.find((t) => t.slot === s.id)
    const native = existing
      ? describe(plan, drivers, existing).op?.mode === 'native'
      : !d.ops.some((o) => o.mode === 'query')
    return d.ops
      .filter((o) => permitted(o) && native === (o.mode === 'native'))
      .sort((a, b) => rank(b.key, goal) - rank(a.key, goal))
      .slice(0, 12)
      .map((o) => {
        const params = structuredClone(o.params)
        const n = channels[s.id]
        if (typeof params.channel === 'number' && Number.isInteger(n) && n > 0 && n <= d.channels)
          params.channel = n
        const text =
          '仪器 ' +
          (i + 1) +
          ' · ' +
          s.model +
          ' ' +
          d.kind +
          ch(params) +
          ' · ' +
          o.label +
          (o.unit ? ' (' + o.unit + ')' : '') +
          (o.mode === 'choice' ? ' · 需用户选择已有测量编号' : '') +
          (o.sensitive ? ' · 需要额外复核' : '')
        return { op: o, slot: s.id, text, params }
      })
  })
  const items: Offer[] = []
  for (let j = 0; j < 12; j++)
    for (const group of lists)
      if (group[j] && items.length < 60) items.push({ ...group[j], id: 'S' + (items.length + 1) })
  return items
}
export function stamp(step: Step) {
  return JSON.stringify([step.quantity, step.point, step.ground, step.range])
}
export function sameMeasurement(o: Op, d: Driver, step: Step) {
  if (o.unit !== measures[step.quantity].unit || !['示波器', '数字万用表'].includes(d.kind)) return false
  return (
    o.key ===
    (
      {
        dc_voltage: 'measure_voltage',
        resistance: 'measure_resistance',
        peak_to_peak: 'measure_vpp',
        frequency: 'measure_frequency',
      } as const
    )[step.quantity]
  )
}
export function facts(plan: Rack, drivers: Driver[], step?: Step, run?: RunData, project?: string) {
  const records: Fact[] = []
  if (step)
    records.push({
      id: 'E200',
      text: (
        '当前板卡步骤（只参考明确关联） · ' +
        step.title +
        ' · ' +
        pointName(step.point) +
        ' · 参考 ' +
        pointName(step.ground) +
        ' · ' +
        measures[step.quantity].label +
        ' · 范围 ' +
        limits(step)
      ).slice(0, 950),
    })
  const origin = run ? (run.job.mode === 'demo' ? '演练合成数据' : '实机顺序执行') : '计划，未执行'
  const rows = plan.steps.map((s, i) => {
    const { op, d } = describe(plan, drivers, s),
      t = run?.job.events.find((e) => e.index === i && e.event === 'complete')
    const r = run?.rows[i]
    const value =
      typeof t?.value === 'number' && Number.isFinite(t.value)
        ? t.value + ' ' + (r?.unit || '')
        : t
          ? typeof t.label === 'string' &&
            /^(ON|OFF|CC|CV|DCV|ACV|RUN|STOP|AUTO|TRUE|FALSE|DC|AC|RMS|NORMAL)$/i.test(t.label)
            ? '状态 ' + t.label
            : '无单一数值'
          : '无完成记录'
    const link =
      step && s.target?.project === project && s.target?.step === step.id && s.target.point === stamp(step)
        ? ' · 用户关联当前测点'
        : ''
    const gate = s.gate ? ' · 操作者区间 ' + s.gate.join(' ~ ') : ''
    const text =
      origin +
      ' · 第 ' +
      (i + 1) +
      ' 步 · 仪器 ' +
      (1 + plan.slots.findIndex((v) => v.id === s.slot)) +
      ' · ' +
      (r?.model || d?.model || '') +
      ch(s.params) +
      ' · ' +
      (r?.label || op?.label || '未知操作') +
      (run ? ' · ' + value : '') +
      gate +
      link +
      (t?.status === 'limit' ? ' · 条件未满足，后续已停止' : '')
    return { id: 'E' + (i + 1), text, done: !!t }
  })
  const start = Math.max(0, rows.findLastIndex((x) => x.done) - 28)
  const included = rows.slice(start, start + 38)
  if (rows.length > included.length)
    records.push({ id: 'E201', text: '只提供部分步骤，共 ' + rows.length + ' 步。不得推断其他结果。' })
  return [...records, ...included.map(({ id, text }) => ({ id, text }))]
}
export function proposal(order: string[], list: Offer[]) {
  if (order.length > 12 || new Set(order).size !== order.length)
    throw Error('本轮建议限 12 个不同操作，请缩小目标。')
  return order.map((id) => {
    const a = list.find((x) => x.id === id)
    if (!a || !permitted(a.op)) throw Error('候选操作已失效。')
    return a
  })
}
export function materialize(items: Offer[]): BenchStep[] {
  return items.map((a) => ({
    id: crypto.randomUUID(),
    slot: a.slot,
    op: a.op.key,
    params: structuredClone(a.params),
  }))
}
export function verifyStudy(study: Study, list: Offer[], run?: RunData) {
  const completed = run?.job.events.filter((e) => e.event === 'complete')
  if (
    completed?.length &&
    !study.claims.some((c) => completed.some((t) => c.refs.includes('E' + (t.index + 1))))
  )
    throw Error('复盘没有引用本轮已完成步骤，请重试。')
  return proposal(study.order, list)
}
