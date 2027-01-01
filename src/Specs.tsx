import { useMemo, useState } from 'react'
import { api, limits, units, type ApiConfig } from './model'
import { passages } from './library'
import { type PickedSpec, citation, specRange } from './specs'
import type { Project } from './storage'
import { stepTitle } from './labels'
export function Specs({
  p,
  config,
  locked,
  apply,
  library,
  settings,
}: {
  p: Project
  config: ApiConfig
  locked: (v: boolean) => void
  apply: (next: Project) => void
  library: () => void
  settings: () => void
}) {
  const [idx, choose] = useState(p.current),
    s = p.steps[idx]
  const [q, search] = useState(s?.point.net || ''),
    [output, set] = useState<PickedSpec[]>([]),
    [err, note] = useState(''),
    [confirmed, confirm] = useState<string>(),
    [busy, wait] = useState(false)
  const [doc, filter] = useState('')
  const matches = useMemo(
    () =>
      passages(
        (p.docs || []).filter((d) => !doc || d.name === doc),
        q,
        6
      ),
    [doc, q, p.docs]
  )
  function reset() {
    set([])
    note('')
    confirm(undefined)
  }
  async function run() {
    reset()
    wait(true)
    locked(true)
    try {
      const r = await api<{ specs: PickedSpec[] }>('ai', {
        ...config,
        action: 'review',
        task: 'spec',
        question: q.trim(),
        evidence: matches.map((m, i) => ({ id: 'E' + (i + 1), text: m.text })),
      })
      set(r.specs)
      if (!r.specs.length) note('未找到可以逐字核验的参数。试试器件型号、引脚名或变量名。')
    } catch (e) {
      note((e as Error).message)
    } finally {
      wait(false)
      locked(false)
    }
  }
  return (
    <div className="stack ledger">
      <div className="between">
        <h3>核对设计依据</h3>
        <button className="link" disabled={busy} onClick={library}>
          导入手册
        </button>
      </div>
      {!!p.steps.length && (
        <label>
          关联测试项
          <select
            disabled={busy}
            value={idx}
            onChange={(e) => {
              choose(+e.target.value)
              search(p.steps[+e.target.value].point.net)
              reset()
            }}
          >
            {p.steps.map((s, i) => (
              <option value={i} key={i}>
                {stepTitle(s)} · {s.point.ref}
              </option>
            ))}
          </select>
        </label>
      )}
      <select
        disabled={busy}
        value={doc}
        aria-label="选择文档"
        onChange={(e) => {
          filter(e.target.value)
          reset()
        }}
      >
        <option value="">所有资料</option>
        {p.docs?.map((d) => (
          <option key={d.name}>{d.name}</option>
        ))}
      </select>
      <input
        style={{ width: '100%' }}
        disabled={busy}
        value={q}
        maxLength={300}
        placeholder="型号、引脚或参数名"
        aria-label="参数名"
        onChange={(e) => {
          search(e.target.value)
          reset()
        }}
      />
      {!matches.length ? (
        <p>请导入资料或调整检索词。扫描件需要先转成文字。</p>
      ) : (
        <>
          <details>
            <summary>预览发送的 {matches.length} 段原文及检索词</summary>
            <p>{q}</p>
            {matches.map((m, i) => (
              <div key={i}>
                <b>
                  E{i + 1}　{citation(m)}
                </b>
                <p>{m.text}</p>
              </div>
            ))}
          </details>
          {config.model && config.baseUrl ? (
            <>
              <small>
                {config.model} · {config.baseUrl}
              </small>
              <button disabled={busy || !q.trim()} className="primary" onClick={run}>
                {busy ? '提取中…' : '发送并提取参数'}
              </button>
            </>
          ) : (
            <button className="secondary" onClick={settings}>
              设置模型
            </button>
          )}
        </>
      )}
      {err && <p role="status">{err}</p>}
      {output.map((r, i) => {
        const source = matches[+r.ref.slice(1) - 1]
        if (!source) return null
        const range = s && specRange(r, source, s)
        const key = r.ref + i
        return (
          <article key={key} className="stack statPanel">
            <div className="between">
              <b>
                {r.kind} · {r.pin}
              </b>
              <small>{citation(source)}</small>
            </div>
            <q>{r.quote}</q>
            <p>模型解释 · {r.condition}</p>
            {range && s && !p.board.demo ? (
              <>
                <b>
                  {limits(s)} → {range.join(' – ')} {units(s)}
                </b>
                <label className="shareToggle">
                  <input
                    style={{ width: 'auto', minWidth: 0 }}
                    type="checkbox"
                    checked={confirmed === key}
                    onChange={(e) => confirm(e.target.checked ? key : undefined)}
                  />
                  我已核对原文、器件、工况、单位和测点，确认该范围适用
                </label>
                <button
                  disabled={confirmed !== key}
                  className="secondary"
                  onClick={() => {
                    const id = crypto.randomUUID()
                    const steps = p.steps.slice()
                    steps[idx] = { ...s, id, range, basis: citation(source) + ' · ' + r.quote }
                    apply({
                      ...p,
                      steps,
                      current: idx,
                      mission: undefined,
                      pending: undefined,
                      sequence: p.sequence?.map((x) => (x === s.id ? id : x)),
                    })
                  }}
                >
                  作为新修订保存并返回测点
                </button>
              </>
            ) : (
              <small>{p.board.demo ? '示例步骤只读' : '仅供核对，未产生可用的范围草稿'}</small>
            )}
          </article>
        )
      })}
    </div>
  )
}
