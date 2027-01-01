import { comparable } from './reference'
import { sources, units, type Mode, type RecordEntry } from './model'
import { stepTitle } from './labels'
import type { Project } from './storage'
import type { Investigation, Evidence } from './reasoning'

const show = (value: number) => String(Number(value.toPrecision(7)))
export function repeatability(p: Project, mode: Mode) {
  const step = p.steps[p.current]
  if (!step) return
  const rows = p.history.filter((r) => r.step.id === step.id && r.mode === mode)
  const latest = rows.at(-1)
  if (!latest) return
  const group = rows.filter(
    (r) =>
      comparable(r, latest) &&
      r.setup === latest.setup &&
      JSON.stringify(r.step.range) === JSON.stringify(latest.step.range)
  )
  if (group.length < 2) return
  let n = 0,
    mean = 0,
    m2 = 0,
    min = Infinity,
    max = -Infinity,
    failed = 0
  for (const row of group) {
    const delta = row.value - mean
    mean += delta / ++n
    m2 += delta * (row.value - mean)
    min = Math.min(min, row.value)
    max = Math.max(max, row.value)
    if (row.verdict === '异常') failed++
  }
  const sd = Math.sqrt(Math.max(m2, 0) / (n - 1)),
    span = max - min,
    sem = sd / Math.sqrt(n)
  if (![mean, sd, span, sem].every(Number.isFinite)) return
  const unit = units(step)
  const text = [
    stepTitle(step),
    step.point.ref,
    sources[mode],
    latest.device,
    latest.setup ? '同一工况标记' : '未标记工况',
    'n=' + n,
    '单位 ' + unit,
    '均值 ' + show(mean),
    '样本标准差 ' + show(sd),
    '均值标准误 ' + show(sem),
    '极差 ' + show(span),
    '超限 ' + failed + ' 次',
    '未计入系统误差及样本相关性',
  ].join(' · ')
  return { text, n, mean, sd, sem, span, failed }
}
export function additional(p: Project, record: Investigation): Evidence[] {
  if (record.recordCount === undefined || record.recordCount > p.history.length) return []
  const start = Math.max(record.recordCount, p.history.length - 24)
  return p.history.slice(start).map((r: RecordEntry, i) => ({
    id: 'E' + (1000 + i),
    group: '新增测量',
    text: [
      '新增记录 #' + (start + i + 1),
      r.when,
      stepTitle(r.step),
      r.step.point.ref,
      r.step.point.net,
      '参考端 ' + (r.step.ground?.ref || '待定'),
      sources[r.mode],
      r.device,
      r.value + ' ' + units(r.step),
      r.verdict,
      r.step.range ? '记录时范围 ' + r.step.range.join(' ~ ') : '无判据',
    ]
      .join(' · ')
      .slice(0, 800),
  }))
}
export function describePrior(r: Investigation) {
  return JSON.stringify({
    hypotheses: r.study.claims.map((c) => ({ title: c.title, why: c.why, test: c.test })),
    summary: r.study.summary,
    missing: r.study.missing,
  }).slice(0, 6000)
}
export function journal(r: Investigation) {
  const lines = ['Probe · 工程分析', r.when + ' · ' + r.model, r.question]
  const output = (s: Investigation['study']) => {
    lines.push('', s.summary)
    for (const c of s.claims)
      lines.push(
        '',
        '待验证 · ' + c.title,
        c.why,
        '依据 ' + c.refs.join(' / ') + (c.test ? '　建议复测 ' + c.test : '')
      )
    if (s.order.length) lines.push('', '建议顺序　' + s.order.join(' → '))
    for (const t of s.missing) lines.push('待补充　' + t)
  }
  if (r.prior) lines.push('', '原假设（未经验证）', r.prior)
  output(r.study)
  if (r.review) {
    lines.push('', '交叉复核 · ' + r.review.when + ' · ' + r.review.model)
    output(r.review.study)
  }
  lines.push('', '本次使用的依据', ...r.evidence.map((x) => x.id + '　' + x.group + '　' + x.text))
  return lines.join('\n')
}
