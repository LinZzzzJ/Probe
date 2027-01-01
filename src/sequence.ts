import { makeEntry, units, type Step, type RecordEntry } from './model'
import { actionIndex, type Investigation } from './reasoning'
export function proposed(r: Investigation, steps: Step[]) {
  const indices = r.study.order.map((id) => actionIndex(id, r, steps))
  if (new Set(indices).size !== indices.length || indices.some((i) => i < 0))
    throw Error('原测试步骤已变更，请重新规划。')
  return indices.map((i) => steps[i].id)
}
export function parseBatch(data: string, steps: Step[]) {
  const lines = data
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
  if (lines.shift()?.trim() !== 'step,value,unit') throw Error('表头应为 step,value,unit')
  if (lines.length > 5000) throw Error('最多 5000 条')
  return lines.map((line, i) => {
    const cells = line.split(',').map((v) => v.trim()),
      [index, raw, unit] = cells,
      s = steps[Number(index) - 1]
    if (
      cells.length !== 3 ||
      !s ||
      !/^[1-9]\d*$/.test(index) ||
      unit !== units(s) ||
      !raw ||
      !Number.isFinite(+raw) ||
      !/^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)(e[-+]?\d+)?$/i.test(raw)
    )
      throw Error('第 ' + (i + 2) + ' 行的步骤、数值或单位不符')
    return makeEntry(s, +raw, 'manual', 'CSV · 导入')
  })
}
export function simulate(steps: Step[], fault: boolean) {
  const rows: RecordEntry[] = []
  for (const s of steps) {
    if (s.sample === undefined) throw Error('没有模拟样本')
    const r = makeEntry(s, fault && s.point.net === '3V3' ? 1.82 : s.sample, 'demo', '模拟序列')
    rows.push(r)
    if (r.verdict !== '通过') break
  }
  return rows
}
export function advance(queue: string[] | undefined, entry: RecordEntry, steps: Step[]) {
  if (!queue?.length || queue[0] !== entry.step.id) return
  const next = queue.slice(1)
  if (entry.verdict !== '通过')
    return { state: 'pause' as const, index: steps.findIndex((s) => s.id === entry.step.id), next: [] }
  if (!next.length)
    return { state: 'done' as const, index: steps.findIndex((s) => s.id === entry.step.id), next }
  const index = steps.findIndex((s) => s.id === next[0])
  if (index < 0) return
  return { state: 'next' as const, index, next }
}
