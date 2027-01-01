import type { Project } from './storage'
import type { Topic } from './reasoning'
import { stepTitle } from './labels'
import { sources, units } from './model'
export type Example = {
  when: string
  issue: string
  action: string
  point: string
  proof: string
  mode: string
  origin: string
}
export function memories(p: Project): Example[] {
  const m = p.mission
  const records = p.history.slice(m?.start || 0, m?.end).filter((r) => r.mode === m?.mode)
  const rounds: Example[] = [...(p.cases || [])]
  if (
    m?.proof &&
    records.length &&
    !rounds.some((r) => r.proof === m.proof && r.issue === m.goal && r.mode === sources[m.mode])
  ) {
    const failures = records.filter((r) => r.verdict === '异常')
    const key = failures.at(-1) || records.at(-1)!
    rounds.push({
      when: records.at(-1)!.when,
      issue: m.goal,
      action: records
        .slice(-8)
        .map((r) => stepTitle(r.step) + ' ' + r.value + ' ' + units(r.step) + ' ' + r.verdict)
        .join(' / ')
        .slice(0, 1500),
      point: key.step.point.ref,
      proof: m.proof,
      mode: sources[m.mode],
      origin: p.board.name,
    })
  }
  for (const r of p.repairs || [])
    if (r.state === '复测通过')
      rounds.push({
        when: r.when,
        issue: r.issue,
        action: r.action,
        point: r.point,
        proof: '人工确认复测通过',
        mode: '维修记录',
        origin: p.board.name,
      })
  return rounds
}
function terms(raw: string) {
  const parts = raw.toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9_.]+/gu) || []
  return new Set(
    parts.flatMap((s) =>
      /[\p{Script=Han}]/u.test(s) && s.length > 2
        ? Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2))
        : [s]
    )
  )
}
export function similar(rows: Example[], q: string) {
  const wanted = terms(q)
  return rows
    .map((row) => {
      const keys = terms([row.issue, row.point, row.action].join(' '))
      const hits = [...wanted].filter((t) => keys.has(t))
      return { row, hits }
    })
    .filter((x) => !wanted.size || x.hits.length)
    .sort((a, b) => b.hits.length - a.hits.length || b.row.when.localeCompare(a.row.when))
}
export function shareCase(row: Example) {
  return JSON.stringify(
    {
      format: 'probe-case-1',
      issue: row.issue,
      action: row.action,
      point: row.point,
      proof: row.proof,
      mode: row.mode,
    },
    null,
    2
  )
}
export function importCase(s: string): Example {
  const o = JSON.parse(s)
  if (
    o?.format !== 'probe-case-1' ||
    !['issue', 'action', 'point', 'proof', 'mode'].every(
      (k) => typeof o[k] === 'string' && o[k].length <= 2000
    )
  )
    throw Error('请选择 Probe 案例文件')
  return {
    when: new Date().toISOString(),
    issue: o.issue,
    action: o.action,
    point: o.point,
    proof: o.proof,
    mode: o.mode,
    origin: '外部导入 · 待核验',
  }
}
export function recallTopic(row: Example, q: string): Topic {
  return {
    task: 'recall',
    question: ('比较本次现象和历史案例，指出差别与可验证的检查，不能直接复用旧结论。' + q).slice(0, 1800),
    extra: [
      (row.origin.startsWith('外部') ? '外部导入 · 待核验 · ' : '') + row.mode,
      row.issue,
      row.point,
      row.action,
      row.proof,
    ].map((t, i) => ({
      id: 'E' + (8200 + i),
      group: '历史案例',
      text: (['来源', '旧现象', '旧测点', '旧经过', '旧结论'][i] + ' · ' + t).slice(0, 790),
    })),
  }
}
