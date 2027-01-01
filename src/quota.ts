import { totals, logs, usageId, logRow, rates, type Log, type Rate } from './usage'
export type Budget = { calls: number; usd: number }
const key = 'probe-daily-budget'
export function budget(): Budget {
  const raw = localStorage.getItem(key)
  if (!raw) return { calls: 0, usd: 0 }
  return parseBudget(JSON.parse(raw))
}
export function parseBudget(b: Budget) {
  if (
    !Number.isInteger(b.calls) ||
    b.calls < 0 ||
    b.calls > 2000 ||
    !Number.isFinite(b.usd) ||
    b.usd < 0 ||
    b.usd > 1e6
  )
    throw Error('每日请求上限为 0 至 2000 的整数，费用应为非负数。')
  return { calls: b.calls, usd: b.usd }
}
export function configure(b: Budget) {
  localStorage.setItem(key, JSON.stringify(parseBudget(b)))
}
export function today(rows: Log[], now = Date.now()) {
  const from = new Date(now)
  from.setHours(0, 0, 0, 0)
  const end = new Date(+from)
  end.setDate(end.getDate() + 1)
  return rows.filter((r) => r.when >= +from && r.when < +end)
}
export function checkQuota(b: Budget, rows: Log[], prices: Record<string, Rate>, model: string) {
  if (b.calls && rows.length >= b.calls) throw Error('今日请求次数已用完，可在 AI 用量中调整。')
  if (b.usd) {
    const t = totals(rows, prices)
    if (t.usd >= b.usd) throw Error('今日估算费用已达上限。已暂停新请求。')
    if (!prices[model] || rows.some((x) => x.ok && (!x.usage || !prices[usageId(x)])))
      throw Error('存在未计价的模型或缺少用量回传。请检查 AI 用量与费用上限。')
  }
}
export async function metered<T>(request: object, run: () => Promise<T>) {
  const send = () => {
    checkQuota(budget(), today(logs()), rates(), usageId(logRow(request, 0, true, undefined)))
    return run()
  }
  const cap = budget()
  if ((cap.calls || cap.usd) && navigator.locks) return navigator.locks.request('probe-api-daily', send)
  return send()
}
