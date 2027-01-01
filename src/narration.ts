import { type Step, units, limits, measures, pointName } from './model'
import type { Turn } from './pilot'
import { stepNote, stepTitle } from './labels'
export function scriptFor(s: Step | undefined, last: Turn | undefined, reason: string, demo: boolean) {
  const parts = [demo ? '模拟演练' : '']
  if (last) {
    const e = last.entry
    parts.push('刚才的' + stepTitle(e.step) + '，' + e.value + ' ' + units(e.step) + '，' + e.verdict)
  }
  parts.push(reason)
  if (s) {
    parts.push('下一项，' + stepTitle(s))
    if (!s.ground || !s.range) parts.push('缺少参考端或判据，请先核对设计')
    else {
      const scope = ['frequency', 'peak_to_peak'].includes(s.quantity)
      if (s.quantity === 'resistance') parts.push('请先确认完全断电放电')
      parts.push(
        stepNote(s).slice(0, 130),
        (scope ? '示波器' : '数字万用表') + '，' + measures[s.quantity].label,
        '参考端 ' + pointName(s.ground),
        '信号端 ' + pointName(s.point),
        '预期 ' + limits(s)
      )
    }
  }
  return parts
    .filter(Boolean)
    .join('。')
    .replaceAll(' – ', ' 到 ')
    .replaceAll('Ω', '欧姆')
    .replaceAll(' · ', '，')
}
