import { DailyBudget } from './Budget'
import { useState, useEffect } from 'react'
import { ChartNoAxesCombined, ArrowUpRight } from 'lucide-react'
import { usageWindow, logs, rates, storeRate, totals, usageId, cost, type Rate, type Log } from './usage'
import { download } from './storage'
import { tableCSV } from './reference'
import './engineer.css'
const fmt = (n: number) => n.toLocaleString('en-US')
const money = (x: number) => '$' + x.toFixed(6)
function useLogs() {
  const [rows, set] = useState(logs)
  useEffect(() => {
    const sync = () => set(logs())
    window.addEventListener('probe-usage', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('probe-usage', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return rows
}
export function UsageButton({ show }: { show: () => void }) {
  const rows = useLogs()
  return (
    <button className="mode usageChip" onClick={show} title="查看调用、Token 与费用" aria-label="AI 用量">
      <ChartNoAxesCombined size={14} />
      AI 用量{rows.length > 0 && <b>{rows.length}</b>}
    </button>
  )
}
function Pricing({ name, old, refresh }: { name: string; old?: Rate; refresh: () => void }) {
  const [a, setA] = useState(old ? String(old.input) : ''),
    [b, setB] = useState(old ? String(old.output) : ''),
    [msg, set] = useState('')
  return (
    <form
      className="flowBar"
      onSubmit={(e) => {
        e.preventDefault()
        try {
          storeRate(name, { input: +a, output: +b })
          refresh()
          set('已更新')
        } catch {
          set('无法保存')
        }
      }}
    >
      <small>{name}</small>
      <input
        required
        aria-label={'输入单价 ' + name}
        type="number"
        min="0"
        max="100000"
        step="any"
        value={a}
        placeholder="输入"
        onChange={(e) => {
          setA(e.target.value)
          set('')
        }}
      />
      <input
        required
        aria-label={'输出单价 ' + name}
        type="number"
        min="0"
        max="100000"
        step="any"
        value={b}
        placeholder="输出"
        onChange={(e) => {
          setB(e.target.value)
          set('')
        }}
      />
      <button className="link">保存</button>
      {msg}
    </form>
  )
}
const day = (t: number) => new Date(t).toLocaleDateString()
function csv(rows: Log[], prices: Record<string, Rate>) {
  return tableCSV([
    [
      '时间',
      '协议',
      '主机',
      '模型',
      '任务',
      '状态',
      '耗时 ms',
      '输入',
      '输出',
      '缓存读取',
      '缓存写入',
      '估算 USD',
    ],
    ...rows.map((r) => [
      new Date(r.when).toISOString(),
      r.provider,
      r.host,
      r.model,
      r.task,
      r.ok ? '成功' : '失败',
      r.ms,
      r.usage?.input ?? '',
      r.usage?.output ?? '',
      r.usage?.cached ?? '',
      r.usage?.creation ?? '',
      cost(r, prices) ?? '',
    ]),
  ])
}
export function Usage({
  settings,
  roster,
  project,
}: {
  project: string
  settings: () => void
  roster: () => void
}) {
  const all = useLogs(),
    [current, scope] = useState(false),
    rows = current ? all.filter((r) => r.project === project) : all,
    [days, period] = useState(7),
    [name, pick] = useState(''),
    [task, choose] = useState(''),
    [price, update] = useState(rates),
    [limit, more] = useState(30)
  const models = [...new Set(rows.map(usageId))]
  const from = new Date()
  from.setHours(0, 0, 0, 0)
  from.setDate(from.getDate() - days + 1)
  const tasks = [...new Set(rows.map((x) => x.task))]
  const chosen = usageWindow(rows, +from, name, task)
  const t = totals(chosen, price)
  const trend = Array.from({ length: days }, (_, i) => {
    const d = new Date(from)
    d.setDate(from.getDate() + i)
    return { day: day(+d), n: chosen.filter((r) => day(r.when) === day(+d)).length }
  })
  const max = Math.max(1, ...trend.map((x) => x.n))
  return (
    <section className="ledger stack">
      <div className="between wrap">
        <div className="segment">
          {[1, 7, 30].map((n) => (
            <button className={n === days ? 'chosen' : ''} key={n} onClick={() => period(n)}>
              {n === 1 ? '今天' : n + ' 天'}
            </button>
          ))}
        </div>
        <select
          style={{ width: 'auto' }}
          aria-label="工程范围"
          value={current ? 'this' : 'all'}
          onChange={(e) => {
            scope(e.target.value === 'this')
            pick('')
            choose('')
          }}
        >
          <option value="all">全部工程</option>
          <option value="this">当前工程</option>
        </select>
        <select
          style={{ width: 'auto', maxWidth: '100%' }}
          aria-label="筛选任务"
          value={task}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">全部任务</option>
          {tasks.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          style={{ width: 'auto', maxWidth: 'min(245px,100%)' }}
          aria-label="筛选模型"
          value={name}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">全部模型</option>
          {models.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button className="link" onClick={roster}>
          模型分工 →
        </button>
      </div>
      <DailyBudget rows={all} prices={price} />
      <div className="kpis">
        {[
          ['请求次数', t.n + '', t.errors + ' 次失败'],
          ['Token', t.known ? fmt(t.input + t.output) : '—', t.known + ' 次有回传'],
          ['平均耗时', t.n ? (t.average / 1000).toFixed(2) + ' s' : '—', '含网络与解析'],
          ['估算费用', t.billed ? money(t.usd) : '未计价', t.billed + ' 次已计价'],
        ].map(([k, v, d]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
            <small>{d}</small>
          </div>
        ))}
      </div>
      <div className="between wrap">
        <h3>每日请求</h3>
        <small>
          输入 {t.known ? fmt(t.input) : '—'}　输出 {t.known ? fmt(t.output) : '—'}　缓存命中{' '}
          {t.known ? fmt(t.cached) : '—'}
        </small>
      </div>
      <div className="bars">
        {trend.map((r) => (
          <div key={r.day} title={r.day + ' · ' + r.n + ' 次'}>
            <i style={{ height: r.n ? (r.n / max) * 60 + 'px' : '2px', opacity: r.n ? 1 : 0.2 }} />
            {days <= 7 && <small>{r.day.split('/').slice(-2).join('/')}</small>}
          </div>
        ))}
      </div>
      {models.length > 0 && (
        <details>
          <summary>模型单价 · 美元 / 百万 Token</summary>
          <p>按当前输入和输出单价回算。缓存按普通输入估算，费用以服务商账单为准。</p>
          {models.map((n) => (
            <Pricing key={n} name={n} old={price[n]} refresh={() => update(rates())} />
          ))}
        </details>
      )}
      <div className="between">
        <h3>调用记录</h3>
        <button
          className="link"
          disabled={!t.n}
          onClick={() => download(csv(chosen, price), 'Probe-usage.csv')}
        >
          导出 CSV
        </button>
      </div>
      {t.n ? (
        <div className="usageTable">
          {chosen.slice(0, limit).map((r, i) => (
            <div key={i}>
              <span>
                <b>{r.task}</b> · {r.model}
                <small>
                  {new Date(r.when).toLocaleString()} · {r.host}
                </small>
              </span>
              <span>
                {r.usage ? '↑ ' + fmt(r.usage.input) + '　↓ ' + fmt(r.usage.output) : 'Token 未返回'}
                <small>{cost(r, price) !== undefined ? money(cost(r, price)!) : '未计价'}</small>
              </span>
              <span className={!r.ok ? 'error' : ''}>
                {r.ok ? '成功' : '失败'}
                <small>{r.ms} ms</small>
              </span>
            </div>
          ))}
          {limit < t.n && (
            <button className="link" onClick={() => more(limit + 30)}>
              更多
            </button>
          )}
        </div>
      ) : (
        <p>此范围暂无调用。连接测试和每次发送都会在这里单独记录。</p>
      )}
      <div className="between wrap">
        <small>仅保留此端最近 2,000 次请求的统计信息。</small>
        <button className="link" onClick={settings}>
          设置模型 <ArrowUpRight size={14} />
        </button>
      </div>
    </section>
  )
}
