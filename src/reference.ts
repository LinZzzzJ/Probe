import { samePoint, type RecordEntry, type Step, pretty, units, sources } from './model'
import { stepTitle } from './labels'
import type { Project } from './storage'
import { latestByStep } from './workflow'
export type Conditions = { revision: string; serial: string; setup: string }
export type Reference = { conditions: Conditions; when: string; rows: RecordEntry[] }
export type Repair = {
  when: string
  point: string
  issue: string
  action: string
  state: string
  serial: string
}
export function comparable(a: RecordEntry, b: RecordEntry) {
  const x = a.step,
    y = b.step
  return (
    x.id === y.id &&
    x.quantity === y.quantity &&
    !!x.ground &&
    !!y.ground &&
    samePoint(x.point, y.point) &&
    samePoint(x.ground, y.ground) &&
    a.mode === b.mode &&
    a.device === b.device &&
    a.instrumentId === b.instrumentId
  )
}
export function baseline(p: Project, conditions: Conditions): Reference {
  const rows: RecordEntry[] = []
  const active = new Set(p.steps.map((x) => x.id))
  for (const r of latestByStep(p.history).values()) {
    if (!active.has(r.step.id)) continue
    if (r.verdict === '异常') throw Error('存在未关闭的异常，不能设为基准。')
    if (r.mode === 'demo' && !p.board.demo) continue
    rows.push(r)
  }
  if (!rows.length) throw Error('请先记录基准读数。')
  return { conditions, when: new Date().toISOString(), rows }
}
export function comparisons(p: Project) {
  const ref = p.reference
  if (!ref) return []
  const current = latestByStep(p.history)
  return ref.rows.map((original) => {
    const actual = current.get(original.step.id)
    const sameSetup =
      ref.conditions.setup === p.conditions?.setup && ref.conditions.revision === p.conditions?.revision
    const reason = !sameSetup
      ? '工况或版次不同'
      : !actual
        ? '待复测'
        : !comparable(original, actual)
          ? '来源、通道或点位不同'
          : ''
    const delta = actual && !reason ? actual.value - original.value : undefined
    const pct =
      delta !== undefined && original.value !== 0 ? (delta / Math.abs(original.value)) * 100 : undefined
    const label =
      delta === undefined
        ? reason
        : (delta > 0 ? '+' : '') +
          pretty(delta) +
          ' ' +
          units(original.step) +
          (pct === undefined ? '' : ' (' + pretty(+pct.toFixed(3)) + '%)')
    return { original, actual, delta, pct, label }
  })
}
export function comparisonText(p: Project) {
  return comparisons(p).map(({ original, actual, label }) => [
    stepTitle(original.step),
    original.step.point.ref,
    sources[original.mode],
    original.device,
    original.value,
    actual?.value ?? '',
    units(original.step),
    label,
    actual?.verdict || '',
  ])
}
export function tableCSV(rows: (string | number)[][]) {
  return (
    '\uFEFF' +
    rows
      .map((r) =>
        r
          .map(
            (c) =>
              '"' +
              (typeof c === 'string' && /^\s*[-+=@]/.test(c) ? "'" : '') +
              String(c).replaceAll('"', '""') +
              '"'
          )
          .join(',')
      )
      .join('\r\n')
  )
}
