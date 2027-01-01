import { repeatability } from './retest'
import { comparisonText } from './reference'
import { summarize } from './signal'
import type { Project } from './storage'
import { units, pointName, measures, limits, sources, judge, type Mode, type Step } from './model'
import { graph, upstream } from './topology'
import { stepTitle } from './labels'
import { passages } from './library'
import { latestByStep } from './workflow'
export type Evidence = { id: string; text: string; group: string }
export type Topic = { task: 'netlist' | 'reason' | 'signal' | 'recall'; question: string; extra: Evidence[] }
export type Study = {
  summary: string
  claims: { title: string; why: string; refs: string[]; test: string }[]
  order: string[]
  missing: string[]
}
export type Investigation = {
  recordCount?: number
  prior?: string
  review?: { study: Study; model: string; when: string }
  question: string
  model: string
  when: string
  evidence: Evidence[]
  study: Study
  steps: string[]
}
export function routed(p: Pick<Project, 'steps' | 'links'>) {
  if (!p.links?.length) return p.steps
  return p.steps.map((s) => {
    if (s.next || s.quantity !== 'dc_voltage') return s
    for (const net of upstream(s.point.net, p.links!)) {
      const parent = p.steps.find(
        (t) => t.point.net === net && t.quantity === 'dc_voltage' && t.ground?.net === s.ground?.net
      )
      if (parent && p.steps.filter((t) => t.title === parent.title).length === 1)
        return { ...s, next: parent.title }
    }
    return s
  })
}
export function triage(p: Project, mode: Mode) {
  const latest = latestByStep(p.history.filter((r) => r.mode === mode))
  const steps = routed(p)
  return steps
    .map((s, index) => {
      const row = latest.get(s.id),
        problem = row?.verdict === '异常'
      const dependent = steps.find((t) => t.next === s.title && latest.get(t.id)?.verdict === '异常')
      const parent = steps.find((t) => t.title === s.next)
      const parentRow = parent && latest.get(parent.id)
      const reason =
        dependent && row?.verdict !== '通过'
          ? '回查 · ' + dependent.point.ref + ' 上游'
          : problem
            ? parentRow?.verdict === '通过'
              ? '上游已通过，复测本项'
              : parent
                ? '异常，核对 ' + parent.point.ref
                : '异常，复核测量条件'
            : !s.ground
              ? '缺少参考端'
              : !s.range
                ? '缺少判据'
                : !row
                  ? '待测'
                  : '已通过'
      return {
        s,
        index,
        row,
        reason,
        priority:
          dependent && row?.verdict !== '通过'
            ? 0
            : problem
              ? 1
              : !row
                ? 2
                : row.verdict === '待确认'
                  ? 3
                  : 4,
      }
    })
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
}
export function collect(p: Project, query: string, mode: Mode, value?: number) {
  const rows: Evidence[] = []
  let count = 0
  const add = (group: string, text: string, id?: string) => {
    if (text.trim()) rows.push({ group, id: id || 'E' + ++count, text: text.slice(0, 800) })
  }
  const current = p.steps[p.current]
  if (current)
    add(
      '当前测量',
      [
        stepTitle(current),
        pointName(current.point),
        sources[mode],
        value === undefined ? '当前未读数' : value + ' ' + units(current) + ' ' + judge(current, value),
        limits(current),
      ].join(' · ')
    )
  const order = triage(p, mode).sort((a, b) => Number(b.index === p.current) - Number(a.index === p.current))
  for (const { s, index } of order.slice(0, 40))
    add(
      '测试项',
      [
        stepTitle(s),
        pointName(s.point),
        '参考 ' + pointName(s.ground),
        measures[s.quantity].label,
        limits(s),
        s.note,
        s.basis,
        s.next && '回查 ' + s.next,
      ]
        .filter(Boolean)
        .join(' · '),
      'S' + (index + 1)
    )
  const stats = repeatability(p, mode)
  if (stats) add('重复测量', stats.text)
  const g = graph(p.board, p.bom, p.links)
  for (const l of g.links.slice(0, 10)) add('连接', '已确认 ' + l.from + ' → ' + l.ref + ' → ' + l.to)
  for (const l of g.candidate.slice(0, 4)) add('连接', '方向待验证 ' + l.from + ' → ' + l.ref + ' → ' + l.to)
  const q = query.toLowerCase(),
    net = current?.point.net
  const parts = p.board.components
    .map((c) => ({
      c,
      score:
        (q.includes(c.ref.toLowerCase()) ? 8 : 0) +
        (c.pads.some((a) => a.net === net) ? 4 : 0) +
        (/^U/.test(c.ref) ? 1 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
  const bom = new Map(p.bom?.map((r) => [r.ref, r.model]))
  for (const { c } of parts)
    add(
      '器件',
      [
        c.ref,
        c.value,
        bom.get(c.ref),
        c.module,
        c.pads
          .slice(0, 24)
          .map((a) => a.number + '=' + a.net)
          .join(' '),
      ]
        .filter(Boolean)
        .join(' · ')
    )
  for (const r of p.history.slice(-12).reverse())
    add(
      '测量记录',
      [
        r.when,
        stepTitle(r.step),
        pointName(r.step.point),
        sources[r.mode],
        r.device,
        r.value + ' ' + units(r.step),
        r.verdict,
      ].join(' · ')
    )
  const terms = [
    query,
    current?.point.ref,
    net,
    ...parts.slice(0, 3).map(({ c }) => bom.get(c.ref) || c.value),
  ]
    .filter(Boolean)
    .join(' ')
  for (const r of passages(p.docs || [], terms, 6))
    add('资料摘录', r.name + ' · 第 ' + r.page + ' 页\n' + r.text)
  if (p.trace)
    add('波形统计', summarize(p.trace) + (p.trace.step === current?.id ? '' : ' · 与当前测试项不同'))
  for (const line of comparisonText(p)
    .filter((l) => l[5] !== '')
    .slice(0, 6))
    add('基准对比', '项目/测点/基准来源/仪器/基准/本次/单位/差异/判定 · ' + line.join(' · '))
  for (const r of (p.repairs || []).slice(0, 4))
    add('维修记录', [r.point, r.issue, r.action, r.state].join(' · '))
  return rows.slice(0, 100)
}
export function actionIndex(id: string, record: Investigation, steps: Step[]) {
  const i = Number(id.slice(1)) - 1
  return /^S[1-9]\d*$/.test(id) &&
    record.evidence.some((r) => r.id === id) &&
    record.steps[i] === steps[i]?.id &&
    steps[i]
    ? i
    : -1
}
