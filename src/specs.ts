import type { Extract } from './library'
import { units, type Step } from './model'
export type PickedSpec = { ref: string; quote: string; kind: string; condition: string; pin: string }
export const citation = (r: Extract) => r.name + ' · 第 ' + r.page + ' 页'
export function specRange(row: PickedSpec, source: Extract, step: Step): [number, number] | undefined {
  const raw = row.quote
  if (!source.text.includes(raw) || !['推荐工作条件', '保证范围'].includes(row.kind)) return
  if (/absolute|极限|最大额定|典型|typ(?:ical)?\b|damage|stress rating/i.test(source.text)) return
  if (!/推荐工作条件|保证范围|recommended operating|guaranteed/i.test(source.text)) return
  const pair = [
    ...raw.matchAll(
      /(?<![\d.\-−+±\w])(\d+(?:\.\d+)?)\s*(mV|V|kΩ|Ω|MHz|kHz|Hz)?\s*(?:–|~|～|至|to|-)\s*(\d+(?:\.\d+)?)\s*(mV|V|kΩ|Ω|MHz|kHz|Hz)(?![\w/²])/g
    ),
  ]
  if (pair.length !== 1) return
  const [, a, u, b, v] = pair[0]
  const factor: Record<string, number> = { mV: 0.001, kΩ: 1e3, MHz: 1e6, kHz: 1e3 }
  if ((u && u !== v) || !v.endsWith(units(step)) || +a >= +b || !Number.isFinite(+b * (factor[v] || 1)))
    return
  if (step.quantity === 'peak_to_peak' && !/vpp|peak.to.peak|峰峰/i.test(raw)) return
  if (step.quantity === 'dc_voltage' && /vpp|peak.to.peak|峰峰/i.test(raw)) return
  return [+a * (factor[v] || 1), +b * (factor[v] || 1)]
}
