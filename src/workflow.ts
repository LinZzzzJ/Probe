import type { RecordEntry, Step } from './model'

export function latestByStep(history: RecordEntry[]) {
  const map = new Map<string, RecordEntry>()
  for (const r of history) map.set(r.step.id, r)
  return map
}

export function afterReading(
  steps: Step[],
  current: number,
  history: RecordEntry[],
  entry: RecordEntry,
  review?: number
) {
  const rows = latestByStep(history)
  rows.set(entry.step.id, entry)
  const failed = entry.verdict === '异常'
  if (failed) {
    const target = review !== undefined && steps[review]?.title === entry.step.next ? review : current
    return { index: target, report: false, returning: false }
  }
  // Revisit an outstanding fault once the upstream check has a result.
  const back = steps.findIndex((t) => {
    const r = rows.get(t.id)
    return (
      entry.verdict === '通过' &&
      t.next === entry.step.title &&
      r?.verdict === '异常' &&
      r.mode === entry.mode
    )
  })
  const missing = steps.findIndex((t) => !rows.has(t.id))
  const next = steps.findIndex((t, i) => i > current && !rows.has(t.id))
  return {
    index: back >= 0 ? back : next >= 0 ? next : missing >= 0 ? missing : current,
    report: missing < 0 && back < 0,
    returning: back >= 0,
  }
}
