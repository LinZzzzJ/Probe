import { useState } from 'react'
import { ChevronUp, ChevronDown, X } from 'lucide-react'
import { units, limits, type DeviceConfig, type RecordEntry } from './model'
import type { Project } from './storage'
import { stepTitle } from './labels'
import { proposed, parseBatch, simulate } from './sequence'
import { download } from './storage'
export function Sequence({
  suggested,
  p,
  device,
  start,
  update,
  go,
  seed,
  plan,
}: {
  suggested?: string[]
  p: Project
  device: DeviceConfig
  start: (q: string[]) => void
  update: (p: Project) => void
  go: (i: number) => void
  seed: (rows: RecordEntry[]) => void
  plan: () => void
}) {
  const ids = p.steps.map((s) => s.id)
  const clean = (l: string[]) => l.filter((id) => ids.includes(id))
  const [queue, set] = useState(() => suggested ?? (p.sequence ? clean(p.sequence) : ids)),
    [message, note] = useState(suggested ? '请逐项复核模型建议与接线条件' : ''),
    [batch, rows] = useState<RecordEntry[]>([]),
    [tab, select] = useState(0)
  function shift(i: number, j: number) {
    const copy = queue.slice()
    copy.splice(j, 0, ...copy.splice(i, 1))
    set(copy)
  }
  async function upload(file: File) {
    rows([])
    note('')
    try {
      if (file.size > 1024 ** 2) throw Error('文件上限 1 MiB')
      const parsed = parseBatch(await file.text(), p.steps)
      rows(parsed)
    } catch (e) {
      note((e as Error).message)
    }
  }
  const available = (p.investigations || []).filter((r) => r.study.order.length)
  if (!p.steps.length) return <p>请先添加测试步骤。</p>
  return (
    <div className="sheetView sequenceView">
      <div className="segment full">
        {['测试序列', '批量判定'].map((s, i) => (
          <button
            aria-pressed={tab === i}
            className={tab === i ? 'chosen' : ''}
            key={i}
            onClick={() => {
              select(i)
              note('')
            }}
          >
            {s}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <>
          <div className="flowBar seqTools">
            <button className="link" onClick={plan}>
              AI 规划
            </button>
            <button onClick={() => set(ids)}>全部步骤</button>
            <button onClick={() => set([])}>清空选择</button>
            <button
              onClick={() => {
                update({ ...p, sequence: queue })
                note('序列已保存')
              }}
              disabled={!queue.length}
            >
              保存序列
            </button>
          </div>
          {!!available.length && (
            <select
              aria-label="已存规划"
              value=""
              onChange={(e) => {
                try {
                  set(proposed(available[+e.target.value], p.steps))
                  note('请逐项复核模型建议与接线条件')
                } catch (err) {
                  note((err as Error).message)
                }
              }}
            >
              <option value="" disabled>
                导入已存 AI 顺序
              </option>
              {available.map((r, i) => (
                <option value={i} key={i}>
                  {r.model} · {r.question}
                </option>
              ))}
            </select>
          )}
          <div className="rows">
            {queue.map((id, i) => {
              const s = p.steps[ids.indexOf(id)]
              return (
                <div className="flowBar" key={id}>
                  <button className="row grow" style={{ flex: 1 }} onClick={() => go(ids.indexOf(id))}>
                    <b>{i + 1}</b>
                    <span className="grow">
                      {stepTitle(s)} · {s.point.ref}
                    </span>
                    <small>{limits(s)}</small>
                  </button>
                  <button title="上移" disabled={!i} onClick={() => shift(i, i - 1)}>
                    <ChevronUp size={16} />
                  </button>
                  <button title="下移" disabled={i === queue.length - 1} onClick={() => shift(i, i + 1)}>
                    <ChevronDown size={16} />
                  </button>
                  <button title="移出序列" onClick={() => set(queue.filter((x) => x !== id))}>
                    <X size={16} />
                  </button>
                </div>
              )
            })}
          </div>
          {ids.length !== queue.length && (
            <select value="" aria-label="追加步骤" onChange={(e) => set([...queue, e.target.value])}>
              <option value="" disabled>
                追加步骤
              </option>
              {p.steps
                .filter((s) => !queue.includes(s.id))
                .map((s) => (
                  <option value={s.id} key={s.id}>
                    {stepTitle(s)}
                  </option>
                ))}
            </select>
          )}
          <small>记录通过后自动前进，异常、待确认或手动跳步会暂停序列。每次真机读数仍需核对接线。</small>
          <div className="flowBar">
            <button disabled={!queue.length} className="primary" onClick={() => start(queue)}>
              按序测试 · {queue.length} 项
            </button>
            {device.mode === 'demo' && p.board.demo && (
              <button
                className="secondary"
                disabled={!queue.length || queue.some((id) => p.steps[ids.indexOf(id)].sample === undefined)}
                onClick={() => {
                  rows(
                    simulate(
                      queue.map((id) => p.steps[ids.indexOf(id)]),
                      device.fault
                    )
                  )
                  select(1)
                }}
              >
                模拟执行
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <label>
            导入批量读数 · 按原流程编号
            <input
              type="file"
              accept=".csv"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void upload(f)
                e.target.value = ''
              }}
            />
          </label>
          <button
            className="link"
            onClick={() =>
              download(
                'step,value,unit\r\n' + p.steps.map((s, i) => [i + 1, '', units(s)].join(',')).join('\r\n'),
                'Probe-template.csv'
              )
            }
          >
            下载读数模板
          </button>
          <small>
            step 为原测试流程的编号，从 1 开始。value 为读数，unit
            为步骤标注的基本单位。导入时间不代表实测时间。
          </small>
          {batch.length > 0 && (
            <>
              <h3>
                {batch.length} 条 · 通过 {batch.filter((r) => r.verdict === '通过').length} · 异常{' '}
                {batch.filter((r) => r.verdict === '异常').length} · 待确认{' '}
                {batch.filter((r) => r.verdict === '待确认').length}
              </h3>
              <div className="rows">
                {batch.slice(0, 200).map((r, i) => (
                  <div className="row" key={i}>
                    <b>{r.step.point.ref}</b>
                    <span className="grow">{stepTitle(r.step)}</span>
                    <span>
                      {r.value} {units(r.step)}
                    </span>
                    <b className={r.verdict === '异常' ? 'error' : ''}>{r.verdict}</b>
                  </div>
                ))}
              </div>
              <button className="primary" onClick={() => seed(batch)}>
                另存{batch[0].mode === 'demo' ? '模拟' : '导入'}轮次并查看报告
              </button>
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  )
}
