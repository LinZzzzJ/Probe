import type { Rack } from './bench'
import type { Job, StationRow } from './benchPlan'

export function streams(plan: Rack, rows: StationRow[], job: Job, limit = job.events.length) {
  const tracks = new Map<
    string,
    {
      row: StationRow
      slot: string
      index: number
      active: boolean
      limit: boolean
      samples: { at: number; value: number }[]
    }
  >()
  for (const t of job.events.slice(0, limit)) {
    const step = plan.steps[t.index],
      row = rows[t.index]
    if (!row || !step || t.event === 'ready') continue
    const key = JSON.stringify([step.slot, step.op, step.params, step.target?.point, row.unit])
    const track = tracks.get(key) ?? {
      row,
      slot: step.slot,
      index: t.index,
      active: false,
      limit: false,
      samples: [],
    }
    track.active = t.event === 'start' && job.status === 'running'
    track.limit = t.status === 'limit'
    track.index = t.index
    if (t.event === 'complete' && typeof t.value === 'number' && Number.isFinite(t.value))
      track.samples.push({ at: t.at ?? job.started ?? 0, value: t.value })
    tracks.set(key, track)
  }
  return [...tracks.values()]
    .filter((t) => t.active || t.samples.length || t.limit)
    .sort((a, b) => b.index - a.index)
}
export function summarizeReadings(v: number[]) {
  if (!v.length || !v.every(Number.isFinite)) return
  const low = Math.min(...v),
    high = Math.max(...v)
  const mean = v.reduce((sum, x) => sum + x / v.length, 0)
  const sd = v.length > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (v.length - 1)) : undefined
  const coords = v
    .map((x, i) =>
      [
        4 + (152 * i) / Math.max(1, v.length - 1),
        low === high ? 19 : 34 - (30 * (x - low)) / (high - low),
      ].join(',')
    )
    .join(' ')
  return { low, high, mean, sd, coords }
}
