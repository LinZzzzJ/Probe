import type { Project } from './storage'
import { type Mode, type Step, units, sources } from './model'
import { routed, collect, type Evidence } from './reasoning'
import { functionOf } from './atlas'
import { stepTitle } from './labels'
export type Mission = {
  guided?: boolean
  goal: string
  mode: Mode
  start: number
  end?: number
  order: string[]
  active: boolean
  proof?: string
  reason?: string
}
export const pause = (m?: Mission) => (m ? { ...m, active: false } : undefined)
export function unsafeGoal(s: string) {
  return /市电|高压|带电裸露|强电|电击|火花|冒烟|烧焦|烫手|发烫|过热|220\s*v|230\s*v|mains|smoke|overheat/i.test(
    s
  )
}
export function tier(s: Step) {
  const role = functionOf(s.point.net)
  return s.quantity === 'resistance' ? 0 : role === '供电' ? 1 : role === '复位' ? 2 : 3
}
export function agenda(p: Project, goal: string, prior: string[] = []) {
  const order = routed(p)
  const keywords = /下载|烧录|调试器|SWD/i.test(goal)
    ? ['下载与启动', '时钟']
    : /串口|通信|UART|I2C/i.test(goal)
      ? ['通信']
      : /时钟|clock/i.test(goal)
        ? ['时钟']
        : []
  const sorted = order.map((s, i) => ({
    s,
    i,
    rank: prior.includes(s.id)
      ? prior.indexOf(s.id)
      : 100 + (keywords.includes(functionOf(s.point.net)) ? 0 : goal.includes(s.point.ref) ? 1 : 2),
  }))
  sorted.sort((a, b) => tier(a.s) - tier(b.s) || a.rank - b.rank || a.i - b.i)
  const names = new Map(order.map((s) => [s.title, s]))
  const seen = new Set<string>(),
    ids: string[] = []
  function visit(s: Step) {
    if (seen.has(s.id)) return
    seen.add(s.id)
    const parent = s.next && names.get(s.next)
    if (parent && tier(parent) <= tier(s)) visit(parent)
    ids.push(s.id)
  }
  for (const { s } of sorted) visit(s)
  return ids
}
export function roundHistory(p: Pick<Project, 'mission' | 'history' | 'mode'>) {
  const m = p.mission
  return m && m.mode === p.mode && (m.end === undefined || m.end === p.history.length)
    ? p.history.slice(m.start, m.end).filter((r) => r.mode === m.mode)
    : p.history
}
export function decide(p: Project, m: Mission) {
  const steps = routed(p),
    records = p.history.slice(m.start, m.end).filter((r) => r.mode === m.mode)
  const last = new Map(records.map((r, i) => [r.step.id, { r, i }]))
  const order = m.order.map((id) => steps.findIndex((s) => s.id === id)).filter((i) => i >= 0)
  const passed = order.filter((i) => last.get(steps[i].id)?.r.verdict === '通过').length
  const choice = (index: number, reason: string, state: 'ready' | 'pause' | 'verify' = 'ready') => ({
    index,
    reason,
    state,
    passed,
    total: order.length,
  })
  if (m.mode !== p.mode || m.start > p.history.length || order.length !== m.order.length || !order.length)
    return choice(p.current, '步骤或来源变更，请重新规划。', 'pause')
  if (unsafeGoal(m.goal))
    return choice(p.current, '可能存在风险。暂停测试，请由有资质的人员现场检查。', 'pause')
  for (const index of order) {
    const s = steps[index],
      row = last.get(s.id)
    if (row?.r.verdict === '通过') continue
    if (!row)
      return choice(
        index,
        s.quantity === 'resistance'
          ? '先核对断电条件及判据。'
          : tier(s) === 1
            ? '先建立供电基线。'
            : tier(s) === 2
              ? '核实复位条件，再排查外设。'
              : '逐项核对当前模块。'
      )
    if (row.r.verdict === '待确认') return choice(index, '本项缺少判据，请核对设计资料。', 'pause')
    const failed = records.filter((r) => r.step.id === s.id && r.verdict === '异常').length
    if (failed >= 2) return choice(index, '同一测点重复异常，请检查故障树和测量条件。', 'pause')
    const upstream = steps.findIndex((t) => s.next === t.title)
    if (upstream >= 0 && upstream !== index) {
      const a = last.get(steps[upstream].id)
      if (!a || a.i < row.i) return choice(upstream, s.point.ref + ' 异常，回查上游以区分输入和本级问题。')
      if (a.r.verdict === '通过') return choice(index, '上游复测通过，请复核原测点。')
    }
    return choice(index, '出现异常，先核对接线和条件，再决定是否复测。', 'pause')
  }
  return choice(p.current, '测量完成，请验证最初的功能目标。', 'verify')
}
export function coachEvidence(p: Project, m: Mission, docs = false): Evidence[] {
  const rows = collect(p, m.goal, m.mode).filter((x) =>
    ['测试项', '连接', ...(docs ? ['资料摘录', '器件'] : [])].includes(x.group)
  )
  const current = p.steps[p.current]
  if (current)
    rows.push({
      id: 'E5000',
      text: '当前项目 S' + (p.current + 1) + ' · ' + stepTitle(current) + ' · ' + sources[m.mode],
      group: '任务',
    })
  const history = p.history
    .slice(m.start, m.end)
    .filter((r) => r.mode === m.mode)
    .slice(-16)
  for (const [i, r] of history.entries())
    rows.push({
      id: 'E' + (5100 + i),
      group: '本轮记录',
      text: [r.when, stepTitle(r.step), r.step.point.ref, sources[r.mode], r.value, units(r.step), r.verdict]
        .join(' · ')
        .slice(0, 800),
    })
  return rows.slice(0, 100)
}
