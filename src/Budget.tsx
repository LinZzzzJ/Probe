import { useState } from 'react'
import { budget, configure, today } from './quota'
import { totals, type Log, type Rate } from './usage'
export function DailyBudget({ rows, prices }: { rows: Log[]; prices: Record<string, Rate> }) {
  const [limits, refresh] = useState(() => {
    try {
      return budget()
    } catch {
      return { calls: 0, usd: 0 }
    }
  })
  const [calls, set] = useState(limits.calls ? String(limits.calls) : ''),
    [usd, amount] = useState(limits.usd ? String(limits.usd) : ''),
    [msg, note] = useState('')
  const t = totals(today(rows), prices)
  return (
    <details>
      <summary>
        每日预算　{t.n} / {limits.calls || '不限'} 次　·　${t.usd.toFixed(4)}{' '}
        {limits.usd ? ' / $' + limits.usd : ''}
      </summary>
      <div className="flowBar">
        <label>
          请求次数
          <input
            type="number"
            min={0}
            max={2000}
            placeholder="不限"
            value={calls}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <label>
          估算费用 · USD
          <input
            type="number"
            step="any"
            min={0}
            placeholder="不限"
            value={usd}
            onChange={(e) => amount(e.target.value)}
          />
        </label>
        <button
          className="secondary"
          onClick={() => {
            try {
              const next = { calls: Number(calls), usd: Number(usd) }
              configure(next)
              refresh(next)
              note('已更新')
            } catch (e) {
              note(String(e))
            }
          }}
        >
          保存预算
        </button>
      </div>
      <p role="status">{msg}</p>
      <p>
        留空或 0 表示不限。本机当前入口全部工程共享，按当地日期及最近 2,000
        次记录计算。费用达到上限后暂停下一次请求，最后一笔可能超出。启用费用限制后，未设单价或成功请求没有用量回传也会暂停。实际费用以服务商为准。
      </p>
    </details>
  )
}
