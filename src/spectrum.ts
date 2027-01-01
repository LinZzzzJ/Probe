import { analyze, fmt, type Trace } from './signal'

// Single-sided peak amplitude, periodic Hann window, no DC or zero padding.
export function spectrum(trace: Pick<Trace, 't' | 'v'>) {
  const { n: count, regular, rate } = analyze(trace)
  if (!regular || count < 64) return
  const n = 2 ** Math.floor(Math.log2(count)),
    hz = rate / n
  const x = new Float64Array(n),
    y = new Float64Array(n)
  let mean = 0
  for (let i = 0; i < n; i++) mean += (trace.v[i] - mean) / (i + 1)
  for (let i = 0; i < n; i++) x[i] = (trace.v[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) {
      const v = x[i]
      x[i] = x[j]
      x[j] = v
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size >> 1
    for (let k = 0; k < half; k++) {
      const theta = (-2 * Math.PI * k) / size,
        c = Math.cos(theta),
        s = Math.sin(theta)
      for (let i = k; i < n; i += size) {
        const j = i + half,
          re = c * x[j] - s * y[j],
          im = s * x[j] + c * y[j]
        x[j] = x[i] - re
        y[j] = y[i] - im
        x[i] += re
        y[i] += im
      }
    }
  }
  const bins = new Float64Array(n / 2 + 1)
  let peak = 1
  for (let i = 1; i <= n / 2; i++) {
    bins[i] = ((i === n / 2 ? 2 : 4) * Math.hypot(x[i], y[i])) / n
    if (bins[i] > bins[peak]) peak = i
  }
  const top = bins[peak],
    max = Math.min(700, n / 2),
    bars = new Float64Array(max)
  for (let i = 1; i < bins.length; i++) {
    const k = Math.floor(((i - 1) * max) / (n / 2))
    bars[k] = Math.max(bars[k], bins[i])
  }
  const path = Array.from(
    bars,
    (v, i) => 'M' + (i + 0.5) + ' 100v-' + (top ? (95 * v) / top : 0).toFixed(2)
  ).join('')
  const note =
    '前 ' +
    n +
    ' 点 · 去均值 · Hann 窗 · 分辨率 ' +
    fmt(hz) +
    ' Hz · ' +
    (top ? '最强频点 ' + fmt(hz * peak) + ' Hz · ' + fmt(top) + ' Vpk' : '未见交流分量')
  return { n, hz, peakHz: peak * hz, top, bars, path, note, nyquist: rate / 2 }
}
