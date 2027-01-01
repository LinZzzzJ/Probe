import { agenda, tier, unsafeGoal } from './mission'
import { routed, type Study } from './reasoning'
import {
  judge,
  units,
  limits,
  pointName,
  measures,
  sources,
  samePoint,
  allPoints,
  type Mode,
  type Step,
  type RecordEntry,
} from './model'
import { stepTitle } from './labels'
import type { Project } from './storage'
import type { Driver, Rack, Slot } from './bench'
import { append, type Latest } from './benchPlan'
import { sameMeasurement } from './conductor'
import { rail } from './topology'

export type Reading = {
  model: string
  channel?: number
  label: string
  unit: string
  value: number
  at: number
}
export type Turn = { parallel?: boolean; entry: RecordEntry; readings: Reading[]; job?: string }
export type Route = { state: 'ready' | 'hold' | 'verify'; reason: string; allowed: number[] }
export type Rig = { meter: string; scope: string; source: string; scopeChannel: number; powerChannel: number }
export const blankRig: Rig = { meter: '', scope: '', source: '', scopeChannel: 1, powerChannel: 1 }
export function paths(p: Project, goal: string, turns: Turn[]): Route {
  const steps = routed(p)
  const hold = (reason: string): Route => ({ state: 'hold', reason, allowed: [] })
  if (!steps.length) return hold('当前工程没有可用测试项。请先添加测点与判据。')
  if (unsafeGoal(goal)) return hold('存在风险，请暂停并交由现场工程师复核。')
  const latest = (s: Step) => turns.findLast((t) => t.entry.step.id === s.id)
  const pass = (s: Step) => latest(s)?.entry.verdict === '通过'
  const ordered = agenda(p, goal)
    .map((id) => steps.findIndex((t) => t.id === id))
    .filter((i) => i >= 0)
  const fail = turns.findLast((t) => t.entry.verdict === '异常' && latest(t.entry.step) === t)
  if (fail) {
    const fault = steps.findIndex((s) => s.id === fail.entry.step.id),
      s = steps[fault]
    if (!s || s.quantity === 'resistance')
      return hold('前置检查异常。暂停后续操作，请复核接线、断电条件和判据。')
    if (turns.filter((t) => t.entry.step.id === s.id && t.entry.verdict === '异常').length > 1)
      return hold('同一点重复超限。暂停后续测试，检查测量条件与相关器件，处理后开始新一轮。')
    const upstream = steps.filter((t) => t.title === s.next && t.id !== s.id)
    if (upstream.length !== 1) return hold('当前测点异常，缺少唯一的上游检查。请核对测量条件和原理图。')
    const a = upstream[0],
      parent = latest(a)
    if (!parent || turns.indexOf(parent) < turns.indexOf(fail)) {
      if (!pass(a) || a.quantity === 'resistance') return hold('上游前提未确认，暂停复测。')
      return {
        state: 'ready',
        allowed: [steps.indexOf(a)],
        reason: s.point.ref + ' 超限。回查 ' + a.point.ref + '，区分输入变化和本级异常。',
      }
    }
    if (!pass(a)) return hold('上游也存在异常。暂停下游测试，先排查输入。')
    return {
      state: 'ready',
      allowed: [fault],
      reason: '上游复测在区间内。核对工况和探头位置后复测 ' + s.point.ref + '。',
    }
  }
  if (turns.some((t) => t.entry.verdict === '待确认'))
    return hold('缺少设计判据。请先核对手册和设计要求，补齐区间后重新开始。')
  const todo = ordered.filter((i) => !pass(steps[i]))
  if (!todo.length)
    return { state: 'verify', allowed: [], reason: '逐项读数满足判据。还需单独验证最初的功能目标。' }
  const level = Math.min(...todo.map((i) => tier(steps[i])))
  const allowed = todo
    .filter((i) => {
      const s = steps[i],
        parent = steps.filter((t) => t.title === s.next)
      return tier(s) === level && (!s.next || (parent.length === 1 && pass(parent[0])))
    })
    .slice(0, 36)
  if (!allowed.length) return hold('测试依赖不完整或存在循环，请检查上下游关系。')
  return {
    state: 'ready',
    allowed,
    reason: [
      '先确认断电条件和输入阻抗。',
      '先确认供电，再排查下游信号。',
      '检查复位条件，确认主控能否启动。',
      '按功能依赖核对信号。',
    ][level],
  }
}
export function actualPoint(p: Project, s: Step) {
  if (!s.ground || s.ground.net === s.point.net || !s.point.net || !s.ground.net) return false
  const points = allPoints(p.board)
  return points.some((x) => samePoint(x, s.point)) && points.some((x) => samePoint(x, s.ground!))
}
export function pilotPlan(s: Step, slots: Slot[], drivers: Driver[], rig: Rig): Rack {
  let r: Rack = { slots: [], steps: [] }
  function use(id: string, kind: string, key: string, channel: number, primary = false) {
    const slot = slots.find((t) => t.id === id),
      d = drivers.find((t) => t.model === slot?.model)
    const op = d?.ops.find((o) => o.mode === 'query' && (primary ? sameMeasurement(o, d, s) : o.key === key))
    if (id && r.slots.some((v) => v.id === id) && key !== 'measure_current')
      throw Error('请为每个角色指定独立的仪器。')
    if (!slot || !slot.address || !d || d.kind !== kind || !op)
      throw Error('请在仪器中心配置支持此项测量的' + kind + '及地址。')
    if (!Number.isInteger(channel) || channel < 1 || channel > d.channels)
      throw Error('请检查 ' + d.model + ' 通道。')
    if (!r.slots.some((x) => x.id === slot.id)) r.slots.push(slot)
    r = append(r, slot, op)
    if ('channel' in op.params) r.steps.at(-1)!.params.channel = channel
  }
  const scope = s.quantity === 'frequency' || s.quantity === 'peak_to_peak'
  use(scope ? rig.scope : rig.meter, scope ? '示波器' : '数字万用表', '', scope ? rig.scopeChannel : 1, true)
  if (s.quantity === 'dc_voltage' && rail(s.point.net)) {
    if (rig.source) {
      use(rig.source, '直流电源', 'measure_voltage', rig.powerChannel)
      use(rig.source, '直流电源', 'measure_current', rig.powerChannel)
    }
    if (rig.scope) use(rig.scope, '示波器', 'measure_vpp', rig.scopeChannel)
  }
  return { ...r, guided: true }
}
export function readings(b: Latest, step: Step): Reading[] {
  if (
    b.job.mode !== 'live' ||
    b.job.status !== 'success' ||
    b.rows.length !== b.plan.steps.length ||
    !b.rows.length
  )
    throw Error('采集未完整成功，请先核对现场状态。')
  return b.rows.map((r, i) => {
    const events = b.job.events.filter((e) => e.index === i && e.event === 'complete')
    const t = events[0]
    const op = b.plan.steps[i]
    if (
      !t ||
      events.length !== 1 ||
      r.index !== i ||
      !Number.isSafeInteger(t.at) ||
      (i > 0 && r.unit !== (op.op === 'measure_current' ? 'A' : 'V')) ||
      (!i &&
        op.op !==
          (
            {
              dc_voltage: 'measure_voltage',
              resistance: 'measure_resistance',
              peak_to_peak: 'measure_vpp',
              frequency: 'measure_frequency',
            } as const
          )[step.quantity]) ||
      t.status !== 'done' ||
      typeof t.value !== 'number' ||
      !Number.isFinite(t.value) ||
      !t.at ||
      r.key !== op.op ||
      r.model !== b.plan.slots.find((s) => s.id === op.slot)?.model ||
      r.params.channel !== op.params.channel ||
      (!i && r.unit !== units(step))
    )
      throw Error('读数与当前测点、通道或单位不匹配。')
    return {
      model: r.model,
      label:
        i && op.op === 'measure_voltage'
          ? '电源端电压'
          : i && op.op === 'measure_current'
            ? '输出电流'
            : i && op.op === 'measure_vpp'
              ? '同点峰峰值'
              : r.label,
      channel: typeof r.params.channel === 'number' ? r.params.channel : undefined,
      unit: r.unit,
      value: t.value,
      at: t.at,
    }
  })
}
export function turn(s: Step, mode: Mode, values: Reading[], job?: string): Turn {
  const a = values[0]
  if (!a || a.unit !== units(s) || !Number.isFinite(a.value)) throw Error('读数或单位无效')
  return {
    entry: {
      step: s,
      value: a.value,
      when: new Date(a.at).toISOString(),
      verdict: judge(s, a.value),
      device: a.model + (a.channel ? ' CH' + a.channel : ''),
      mode,
    },
    readings: values,
    job,
  }
}
export function demoReadings(s: Step, fault: boolean) {
  const value = fault && s.point.net === '3V3' && s.quantity === 'dc_voltage' ? 2.84 : s.sample
  if (value === undefined) throw Error('这一步没有示例数据。')
  const at = Date.now(),
    a: Reading[] = [
      {
        model: ['frequency', 'peak_to_peak'].includes(s.quantity) ? 'DS1054Z' : 'DM3068',
        value,
        unit: units(s),
        label: measures[s.quantity].label,
        at,
      },
    ]
  if (s.quantity === 'dc_voltage' && rail(s.point.net))
    a.push(
      { model: 'DP832', channel: 1, label: '电源端电压', unit: 'V', value: 5.01, at },
      { model: 'DP832', channel: 1, label: '输出电流', unit: 'A', value: value === 2.84 ? 0.32 : 0.071, at },
      {
        model: 'DS1054Z',
        channel: 1,
        label: '同点峰峰值',
        unit: 'V',
        value: value === 2.84 ? 0.122 : 0.038,
        at,
      }
    )
  return a
}
export function packet(p: Project, goal: string, history: Turn[], route: Route, docs: boolean) {
  const steps = routed(p)
  const candidates = route.allowed.map((i) => {
    const s = steps[i]
    return {
      id: 'S' + (i + 1),
      text: [
        stepTitle(s),
        pointName(s.point),
        '参考 ' + pointName(s.ground),
        measures[s.quantity].label,
        limits(s),
        s.basis || '缺少依据',
        history.at(-1)?.entry.step.id === s.id ? '可选复测，仅当读数矛盾或不稳定时使用' : '',
        '前置 ' + (s.next || '无'),
        s.note,
      ]
        .join(' · ')
        .slice(0, 900),
    }
  })
  const recent = history.slice(-20).map((t, i) => ({
    id: 'E' + (history.length - Math.min(20, history.length) + i + 1),
    text: [
      sources[t.entry.mode],
      t.parallel ? '软件并发 · 非硬件同步' : '顺序采集',
      t.entry.when,
      stepTitle(t.entry.step),
      pointName(t.entry.step.point),
      '参考 ' + pointName(t.entry.step.ground),
      '主读数判定 ' + t.entry.verdict,
      limits(t.entry.step),
      t.readings
        .map(
          (x, k) =>
            (k ? '辅助' : '主读数') +
            ' ' +
            x.model +
            (x.channel ? ' CH' + x.channel : '') +
            ' ' +
            x.label +
            ' ' +
            x.value +
            ' ' +
            x.unit +
            ' @' +
            x.at
        )
        .join(' / '),
    ]
      .join(' · ')
      .slice(0, 980),
  }))
  const last = history.at(-1),
    measured = last?.entry.step
  const links = (p.links || [])
    .filter(
      (l) =>
        l.from === measured?.point.net ||
        l.to === measured?.point.net ||
        route.allowed.some((i) => [l.from, l.to].includes(steps[i].point.net))
    )
    .slice(0, 12)
    .map((l, i) => ({
      id: 'E' + (5000 + i),
      text: ('已确认依赖 ' + l.from + ' → ' + l.ref + ' → ' + l.to).slice(0, 600),
    }))
  const extra =
    docs && measured
      ? netDetails(p, measured, goal).map((e, i) => ({ id: 'E' + (6000 + i), text: e.slice(0, 940) }))
      : []
  const evidence = [
    ...candidates,
    ...recent,
    ...links,
    ...(last && powerEstimate(last)
      ? [{ id: 'E9901', text: '由 E' + history.length + ' 推算 ' + powerEstimate(last) }]
      : []),
    ...extra,
    { id: 'E9999', text: '本地流程 ' + route.state + ' · ' + route.reason },
  ]
  return {
    evidence,
    question:
      '联动指导 · ' + goal.slice(0, 600) + '\n最新测量 E' + history.length + '。只从当前候选中建议下一步。',
  }
}
export function proposal(study: Study, history: Turn[], route: Route) {
  if (!study.claims.some((c) => c.refs.includes('E' + history.length)))
    throw Error('意见未引用最新测量。已保留本机判断。')
  if (study.order.length > 1) throw Error('一次只能选择一项测量，请重新研判。')
  const id = study.order[0]
  if (!id) return undefined
  const i = Number(id.slice(1)) - 1
  if (!route.allowed.includes(i) || route.state !== 'ready') throw Error('建议违反前置条件，已拦截。')
  return i
}
import { passages } from './library'
export function choices(p: Project, route: Route, turns: Turn[]) {
  const prev = turns.at(-1)?.entry
  if (
    !prev ||
    route.state !== 'ready' ||
    prev.verdict !== '通过' ||
    prev.step.quantity === 'resistance' ||
    turns.some((t) => t.entry.verdict !== '通过')
  )
    return route
  const at = p.steps.findIndex((s) => s.id === prev.step.id)
  if (at < 0 || turns.filter((t) => t.entry.step.id === prev.step.id).length !== 1) return route
  return { ...route, allowed: [...route.allowed, at] }
}
export function explainResult(t: Turn) {
  return (
    [
      t.job,
      t.parallel ? '软件并发，非硬件同步' : '',
      ...t.readings
        .slice(1)
        .map(
          (r) =>
            r.model +
            (r.channel ? ' CH' + r.channel : '') +
            ' ' +
            r.label +
            ' ' +
            r.value +
            ' ' +
            r.unit +
            ' · ' +
            new Date(r.at).toISOString()
        ),
    ]
      .filter(Boolean)
      .join(' / ') || undefined
  )
}

export function savedRound(p: Project) {
  const m = p.mission
  if (
    !m?.guided ||
    m.proof ||
    m.start < 0 ||
    m.end !== p.history.length ||
    !!p.board.demo !== (m.mode === 'demo')
  )
    return
  const rows = p.history.slice(m.start),
    steps = routed(p)
  if (!rows.length || steps.length !== m.order.length || steps.some((s, i) => m.order[i] !== s.id)) return
  const result: Turn[] = []
  for (const entry of rows) {
    const at = steps.findIndex((s) => s.id === entry.step.id)
    const current = steps[at]
    if (
      !current ||
      !entry.capture ||
      entry.mode !== m.mode ||
      !samePoint(current.point, entry.step.point) ||
      !current.ground ||
      !entry.step.ground ||
      !samePoint(current.ground, entry.step.ground) ||
      entry.setup !== p.conditions?.setup ||
      current.quantity !== entry.step.quantity ||
      current.next !== entry.step.next ||
      current.basis !== entry.step.basis ||
      current.range?.[0] !== entry.step.range?.[0] ||
      current.range?.[1] !== entry.step.range?.[1] ||
      judge(current, entry.value) !== entry.verdict
    )
      return
    result.push({ entry, ...entry.capture })
  }
  return result
}

export function netDetails(p: Project, s: Step, goal = '') {
  const net = s.point.net
  const bom = new Map(p.bom?.map((x) => [x.ref, x.model]))
  const pages = new Map(p.board.schematic.refs.map((x) => [x.ref, x.sheet]))
  const parts = p.board.components
    .filter((c) => c.pads.some((a) => a.net === net))
    .sort((a, b) => Number(/^U/.test(b.ref)) - Number(/^U/.test(a.ref)))
    .slice(0, 8)
  const wires = parts.map((c) =>
    [
      '同网',
      c.ref,
      bom.get(c.ref) || c.value,
      c.module,
      pages.get(c.ref),
      c.pads
        .filter((a) => a.net === net)
        .slice(0, 8)
        .map((a) => '引脚 ' + a.number)
        .join('、'),
    ]
      .filter(Boolean)
      .join(' · ')
  )
  const terms = [net, s.point.ref, ...parts.slice(0, 4).map((c) => bom.get(c.ref) || c.value), goal].join(' ')
  const extracts = passages(p.docs || [], terms, 4).map((x) =>
    ['资料摘录', x.name, '第 ' + x.page + ' 页', x.text].join(' · ')
  )
  return [...wires, ...extracts]
}
export function powerEstimate(t: Turn) {
  const [, v, i] = t.readings
  if (
    !v ||
    !i ||
    v.label !== '电源端电压' ||
    i.label !== '输出电流' ||
    v.model !== i.model ||
    v.channel !== i.channel ||
    v.unit !== 'V' ||
    i.unit !== 'A' ||
    !Number.isFinite(v.value * i.value)
  )
    return ''
  return (
    '电源通道约 ' +
    Number((v.value * i.value).toPrecision(4)) +
    ' W' +
    (t.entry.mode === 'demo' ? '' : ' · 两次回读相差 ' + Math.abs(i.at - v.at) + ' ms')
  )
}
