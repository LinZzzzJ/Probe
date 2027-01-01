import type { Project } from './storage'
import { type Mission, decide } from './mission'
import { sources, limits, pointName, measures, units, type ApiConfig } from './model'
import { stepTitle } from './labels'
import type { Evidence, Investigation } from './reasoning'
import { profileId } from './profiles'

export function checkAnswer(study: Investigation['study'], rows: Evidence[], next: string) {
  const last = rows.findLast((x) => x.group === '本轮记录')
  if (
    !last ||
    !study.claims.some((c) => c.refs.includes(last.id)) ||
    study.claims.some((c) => c.test && c.test !== next)
  )
    throw Error('建议未引用最新读数或不符合当前步骤，已保留本地计划。')
}
export const followLimit = 5
export type Follow = {
  id: string
  endpoint: string
  goal: string
  start: number
  mode: Mission['mode']
  steps: Project['steps']
  links: Project['links']
  left: number
  at: number
  waiting?: boolean
  error?: string
  answer?: Investigation
}
export function consent(
  p: Project,
  m: Mission,
  config: ApiConfig,
  enabled: boolean,
  answer?: Investigation
): Follow | undefined {
  if (!config.model || !config.baseUrl || (!enabled && !answer)) return
  return {
    id: p.id,
    endpoint: profileId(config),
    steps: p.steps,
    links: p.links,
    start: m.start,
    mode: m.mode,
    goal: m.goal,
    left: enabled ? followLimit : 0,
    at: p.history.length,
    answer,
  }
}
export function applies(f: Follow, p: Project, config: ApiConfig) {
  const m = p.mission
  return (
    f.id === p.id &&
    !!m &&
    !m.proof &&
    m.goal === f.goal &&
    m.mode === f.mode &&
    m.mode === p.mode &&
    m.start === f.start &&
    f.steps === p.steps &&
    f.links === p.links &&
    f.endpoint === profileId(config) &&
    f.at === p.history.length
  )
}
// Only these fields may be included on the per-reading path. No project attachments or notes.
export function followRequest(p: Project, m: Mission) {
  const d = decide(p, m)
  const records = p.history
    .slice(m.start)
    .filter((r) => r.mode === m.mode)
    .slice(-12)
  const slots = new Set([
    d.index,
    ...records
      .slice()
      .reverse()
      .map((r) => p.steps.findIndex((s) => s.id === r.step.id)),
    ...m.order
      .slice(Math.max(0, m.order.indexOf(p.steps[d.index]?.id)))
      .slice(0, 6)
      .map((id) => p.steps.findIndex((s) => s.id === id)),
  ])
  const evidence: Evidence[] = []
  for (const i of slots) {
    const s = p.steps[i]
    if (!s) continue
    evidence.push({
      id: 'S' + (i + 1),
      group: '测试项',
      text: [
        stepTitle(s),
        pointName(s.point),
        '参考端 ' + pointName(s.ground),
        measures[s.quantity].label,
        limits(s),
      ]
        .join(' · ')
        .slice(0, 720),
    })
  }
  for (const [i, r] of records.entries()) {
    const index = p.steps.findIndex((s) => s.id === r.step.id)
    if (index < 0) continue
    evidence.push({
      id: 'E' + (i + 1),
      group: '本轮记录',
      text: ['S' + (index + 1), sources[r.mode], r.when, r.value, units(r.step), r.verdict].join(' · '),
    })
  }
  const question = [
    '目标 · ' + m.goal,
    '本轮来源 · ' + sources[m.mode],
    '最新记录 E' + records.length,
    d.state === 'ready'
      ? '本地计划下一项 S' + (d.index + 1)
      : d.state === 'verify'
        ? '停止采集，等待功能验收'
        : '暂停，先人工检查',
    d.reason,
  ]
    .join('\n')
    .slice(0, 1850)
  return { question, evidence }
}
