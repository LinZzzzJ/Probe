import { analyze, fmt, type Trace } from './signal'
import type { Project } from './storage'
import { sources, units } from './model'
export type Excursion = { start: number; end: number; peak: number; side: '高' | '低' }
export function scan(w: Trace, lo: number, hi: number) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) throw Error('请输入低于上限的下限')
  const events: Excursion[] = []
  let count = 0,
    out = 0,
    current: Excursion | undefined
  w.v.forEach((v, i) => {
    const side = v < lo ? '低' : v > hi ? '高' : undefined
    if (!side) {
      current = undefined
      return
    }
    out++
    if (!current || current.side !== side) {
      current = { side, start: i, end: i, peak: i }
      count++
      if (events.length < 80) events.push(current)
    } else {
      current.end = i
      if (side === '低' ? v < w.v[current.peak] : v > w.v[current.peak]) current.peak = i
    }
  })
  return { events, count, out }
}
export const eventText = (w: Trace, e: Excursion) =>
  [
    e.side + '于窗口',
    fmt(w.t[e.start]) + ' ~ ' + fmt(w.t[e.end]) + ' s',
    e.end - e.start + 1 + ' 点',
    '极值 ' + fmt(w.v[e.peak]) + ' V',
  ].join(' · ')
export function edges(w: Trace) {
  const a = analyze(w)
  const ac = Math.sqrt(w.v.reduce((n, x) => n + (x - a.mean) ** 2, 0) / a.n)
  const mid = (a.min + a.max) / 2
  let above = 0
  for (let i = 1; i < a.n; i++) {
    const x = w.v[i - 1],
      y = w.v[i],
      span = w.t[i] - w.t[i - 1]
    if (x >= mid && y >= mid) above += span
    else if (x >= mid || y >= mid) above += (span * (Math.max(x, y) - mid)) / Math.abs(y - x)
  }
  return { ac, mid, high: a.frequency ? (100 * above) / a.span : undefined }
}
export function decode(w: Trace, baud: number, threshold: number) {
  const a = analyze(w)
  if (!a.regular || !(baud > 0) || baud * 8 > a.rate || !Number.isFinite(threshold))
    throw Error('请核对阈值、波特率和采样间隔，需等间隔且每位至少 8 点。')
  const bit = a.rate / baud,
    bytes: { value: number; start: number; end: number; valid: boolean }[] = []
  for (let i = 1; i + 9.5 * bit < a.n - 0.5 && bytes.length < 256; i++) {
    if (w.v[i - 1] < threshold || w.v[i] >= threshold) continue
    const bitAt = (j: number) => Number(w.v[Math.round(i + (j + 0.5) * bit)] >= threshold)
    if (bitAt(0)) continue
    let value = 0
    for (let j = 0; j < 8; j++) value |= bitAt(j + 1) << j
    bytes.push({ value, start: i, end: Math.round(i + 9.5 * bit), valid: !!bitAt(9) })
    i += Math.floor(9.5 * bit)
  }
  return bytes
}
export function neighbors(p: Project, w: Trace) {
  return p.history
    .filter((r) => r.step.id === w.step)
    .slice(-5)
    .reverse()
    .map((r) => [r.when, sources[r.mode], r.device, r.value + ' ' + units(r.step), r.verdict].join(' · '))
}
