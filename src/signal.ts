export type Trace = { t: number[]; v: number[]; label: string; step?: string; when: string; notes: string }
export function parseTrace(text: string) {
  const t: number[] = [],
    v: number[] = []
  const lines = text
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
  for (const [i, line] of lines.entries()) {
    const row = line
      .trim()
      .split(/[,;\t]/)
      .map((s) => s.trim())
    if (i === 0 && /^(time|t|时间)/i.test(row[0]) && !Number.isFinite(+row[0])) continue
    if (row.length !== 2 || row.some((s) => !s || !Number.isFinite(+s)))
      throw Error('第 ' + (i + 1) + ' 行需要秒和伏两项数字')
    t.push(+row[0])
    v.push(+row[1])
  }
  analyze({ t, v })
  return { t, v }
}
export function analyze({ t, v }: Pick<Trace, 't' | 'v'>) {
  const n = t.length
  if (n < 2 || n !== v.length || n > 250000) throw Error('采样长度须为 2 至 250000 点')
  let min = Infinity,
    max = -Infinity,
    sum = 0,
    square = 0,
    dtMin = Infinity,
    dtMax = 0
  for (let i = 0; i < n; i++) {
    if (
      !Number.isFinite(t[i]) ||
      !Number.isFinite(v[i]) ||
      Math.abs(v[i]) > 1e14 ||
      (i > 0 && t[i] <= t[i - 1])
    )
      throw Error('时间须递增，采样值须为有效数字')
    if (i) {
      dtMin = Math.min(dtMin, t[i] - t[i - 1])
      dtMax = Math.max(dtMax, t[i] - t[i - 1])
    }
    min = Math.min(min, v[i])
    max = Math.max(max, v[i])
    sum += v[i]
    square += v[i] * v[i]
  }
  const span = t[n - 1] - t[0],
    rate = (n - 1) / span
  if (!Number.isFinite(rate) || rate <= 0) throw Error('时间范围无效')
  const regular = dtMax / dtMin < 1.01
  const pp = max - min,
    mid = (max + min) / 2,
    edges: number[] = []
  let armed = false
  for (let i = 1; i < n && pp > 0; i++) {
    if (v[i - 1] < mid - 0.15 * pp) armed = true
    if (armed && v[i] >= mid && v[i - 1] < mid) {
      edges.push(t[i - 1] + ((t[i] - t[i - 1]) * (mid - v[i - 1])) / (v[i] - v[i - 1]))
      armed = false
    }
  }
  let frequency: number | undefined
  if (edges.length >= 4 && regular) {
    const period = (edges.at(-1)! - edges[0]) / (edges.length - 1)
    if (period * rate >= 5 && edges.slice(1).every((e, i) => Math.abs((e - edges[i]) / period - 1) < 0.08))
      frequency = 1 / period
  }
  return { min, max, pp, mean: sum / n, rms: Math.sqrt(square / n), span, rate, regular, frequency, n }
}
export const fmt = (n?: number) => (n === undefined ? '—' : String(+n.toPrecision(6)))
export function summarize(w: Trace) {
  const a = analyze(w)
  return [
    w.label,
    w.when,
    w.notes,
    a.n + ' 点',
    fmt(a.span) + ' s',
    'Vpp ' + fmt(a.pp) + ' V',
    '样本 RMS ' + fmt(a.rms) + ' V',
    '均值 ' + fmt(a.mean) + ' V',
    a.regular ? '采样率 ' + fmt(a.rate) + ' Sa/s' : '非等间隔',
    a.frequency ? '频率估计 ' + fmt(a.frequency) + ' Hz' : '周期未确认',
  ].join(' · ')
}
export function envelope(v: number[], start: number, end: number) {
  const jump = Math.max(1, Math.ceil((end - start) / 900)),
    points: number[] = []
  for (let i = start; i < end; i += jump) {
    let a = i,
      b = i
    for (let k = i + 1; k < Math.min(end, i + jump); k++) {
      if (v[k] < v[a]) a = k
      if (v[k] > v[b]) b = k
    }
    points.push(Math.min(a, b))
    if (a !== b) points.push(Math.max(a, b))
  }
  return points
}
