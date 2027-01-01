import type { ApiConfig } from './model'
export type Count = { input: number; output: number; cached: number; creation: number }
let activeProject: string | undefined
export const currentProject = () => activeProject
export function selectProject(id: string) {
  activeProject = id
}
export type Log = {
  project?: string
  when: number
  ms: number
  ok: boolean
  model: string
  task: string
  provider: string
  host: string
  usage?: Count
}
export type Rate = { input: number; output: number }
const key = 'probe-usage-1',
  ratesKey = 'probe-rates-1'
const labels: Record<string, string> = {
  test: '连接测试',
  ask: '快速问答',
  diagnosis: '故障定位',
  critique: '交叉复核',
  followup: '复测复盘',
  plan: '测试规划',
  design: '设计复核',
  report: '报告总结',
  signal: '波形复核',
  coach: '步骤指导',
  guide: '读数跟进',
  pilot: '闭环引导',
  coordinate: '联动编排',
  benchReview: '联动复盘',
  spec: '手册提取',
  vision: '视觉检查',
  netlist: '电路解读',
  reason: '故障树',
  recall: '案例复盘',
  embedding: '资料向量',
}
export function usageId(v: Pick<Log, 'model' | 'provider' | 'host'>) {
  return [v.model, v.host, v.provider].join(' · ')
}
function read<T>(k: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null') ?? initial
  } catch {
    return initial
  }
}
export const logs = () => read<Log[]>(key, [])
export const rates = () => read<Record<string, Rate>>(ratesKey, {})
export function storeRate(name: string, r?: Rate) {
  const a = rates()
  if (r) a[name] = r
  else delete a[name]
  localStorage.setItem(ratesKey, JSON.stringify(a))
}
export function count(v: unknown): Count | undefined {
  const c = v as Count
  if (
    !c ||
    ![c.input, c.output, c.cached, c.creation].every((t) => Number.isSafeInteger(t) && t >= 0) ||
    c.cached + c.creation > c.input
  )
    return
  return { input: c.input, output: c.output, cached: c.cached, creation: c.creation }
}
export function logRow(request: object, ms: number, ok: boolean, usage: unknown): Log {
  const req = request as ApiConfig & { task?: string; action: string }
  let host = '地址无效'
  try {
    host = new URL(req.baseUrl).host
  } catch {}
  const model =
    req.apiKey && req.model?.includes(req.apiKey) ? '已隐藏' : (req.model || '未设置').slice(0, 128)
  return {
    when: Date.now(),
    ms: Math.round(ms),
    ok,
    model,
    task: labels[req.task || req.action] || '工程分析',
    provider: req.provider,
    host,
    usage: count(usage),
  }
}
export function track(request: object, ms: number, ok: boolean, usage: unknown, project?: string) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify([{ ...logRow(request, ms, ok, usage), project }, ...logs()].slice(0, 2000))
    )
    window.dispatchEvent(new Event('probe-usage'))
  } catch {}
}
export const cost = (l: Log, price: Record<string, Rate>) => {
  const u = l.usage,
    r = price[usageId(l)]
  return u && r ? (u.input * r.input + u.output * r.output) / 1000000 : undefined
}
export function usageWindow(rows: Log[], since: number, model: string, task: string) {
  return rows.filter((x) => x.when >= since && (!model || usageId(x) === model) && (!task || x.task === task))
}
export function totals(rows: Log[], price: Record<string, Rate>) {
  let input = 0,
    output = 0,
    cached = 0,
    known = 0,
    billed = 0,
    usd = 0,
    ms = 0,
    errors = 0
  for (const r of rows) {
    if (!r.ok) errors++
    ms += r.ms
    if (r.usage) {
      known++
      input += r.usage.input
      output += r.usage.output
      cached += r.usage.cached
    }
    const money = cost(r, price)
    if (money !== undefined) {
      billed++
      usd += money
    }
  }
  return {
    input,
    output,
    cached,
    known,
    usd,
    billed,
    errors,
    n: rows.length,
    average: rows.length ? Math.round(ms / rows.length) : 0,
  }
}
