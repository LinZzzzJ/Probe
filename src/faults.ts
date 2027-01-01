import { routed, type Evidence } from './reasoning'
import { type Mode, type RecordEntry, limits, units, sources, samePoint } from './model'
import type { Project } from './storage'
import { stepTitle } from './labels'
export function faults(p: Project, mode: Mode) {
  const start = p.mission?.mode === mode ? p.mission.start : 0
  const rows = p.history.slice(start).filter((r) => r.mode === mode)
  const steps = routed(p)
  const last = new Map(rows.map((r, i) => [r.step.id, { r, i }]))
  const problems = steps
    .map((s, i) => ({ s, i, row: last.get(s.id) }))
    .filter((x) => x.row?.r.verdict === '异常')
  return { steps, rows, last, problems }
}
export function faultTree(p: Project, mode: Mode, index: number) {
  const { steps, last, rows } = faults(p, mode),
    s = steps[index]
  const bad = s && last.get(s.id)
  if (!s || bad?.r.verdict !== '异常') return
  const compatible = (r: RecordEntry) =>
    r.setup === bad.r.setup && r.step.ground && s.ground && samePoint(r.step.ground, s.ground)
  const newer = (i: number) => {
    const entry = last.get(steps[i]?.id)
    return entry && entry.i > bad.i && compatible(entry.r) ? entry.r : undefined
  }
  const upstream = steps.findIndex((t) => t.title === s.next)
  const supply = newer(upstream)
  const alt = steps.findIndex(
    (t) =>
      t.id !== s.id &&
      t.point.net === s.point.net &&
      t.quantity === s.quantity &&
      !!t.ground &&
      !!s.ground &&
      samePoint(t.ground, s.ground) &&
      !samePoint(t.point, s.point)
  )
  const second = newer(alt)
  const same = rows.filter(
    (r) =>
      r.step.id === s.id &&
      compatible(r) &&
      r.device === bad.r.device &&
      r.instrumentId === bad.r.instrumentId
  )
  const repeated = same.slice(-2).filter((r) => r.verdict === '异常').length === 2
  const hyps = [
    {
      title: '接触或测量条件',
      state: second?.verdict === '通过' ? '值得优先复核' : repeated ? '重复异常，仍需排除' : '待复核',
      why: '确认点位、参考端、量程和操作条件是否与设计一致。',
    },
    {
      title: '上游条件不满足',
      state:
        supply?.verdict === '通过' ? '本次回查不支持' : supply?.verdict === '异常' ? '有测量支持' : '待验证',
      why: upstream < 0 ? '未配置可信的上游依赖。' : '相关前置项 · ' + stepTitle(steps[upstream]),
    },
    {
      title: '本级电路或外部负载',
      state: supply?.verdict === '通过' && repeated ? '值得优先复核' : '待验证',
      why: '需要结合器件工作条件、装配与负载资料进一步区分。',
    },
  ]
  const candidates = [
    {
      i: upstream,
      split: '验证上游条件，区分前级和本级问题',
      priority: 3,
      done: !!supply && supply.verdict !== '待确认',
    },
    {
      i: alt,
      split: '同一网络另一位置，交叉检查接触差异',
      priority: 2,
      done: !!second && second.verdict !== '待确认',
    },
    { i: index, split: '核对条件后复测，区分偶发和持续异常', priority: 1, done: repeated },
  ]
    .filter((x) => x.i >= 0 && !x.done)
    .map((x) => ({ ...x, step: steps[x.i], ready: !!steps[x.i].ground && !!steps[x.i].range }))
    .sort((a, b) => Number(b.ready) - Number(a.ready) || b.priority - a.priority)
  const facts = rows.filter((r) => [s.id, steps[upstream]?.id, steps[alt]?.id].includes(r.step.id)).slice(-10)
  const evidence: Evidence[] = facts.map((r, i) => ({
    id: 'E' + (6000 + i),
    text: [
      r.when,
      stepTitle(r.step),
      r.step.point.ref,
      sources[r.mode],
      r.device,
      r.value + ' ' + units(r.step),
      limits(r.step),
      r.verdict,
      compatible(r) ? '参考点与工况标记一致' : '条件待确认',
    ]
      .join(' · ')
      .slice(0, 800),
    group: '排查记录',
  }))
  return { hyps, candidates, evidence, repeated }
}
