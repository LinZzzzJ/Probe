import { useState, useMemo } from 'react'
import { ArrowRight, ChevronRight, Sparkles } from 'lucide-react'
import { api, sources, type ApiConfig, type Mode } from './model'
import type { Project } from './storage'
import { stepTitle } from './labels'
import { collect, triage, actionIndex, type Study, type Investigation } from './reasoning'
import { Critique } from './Critique'
import { caption, profileId, presets } from './profiles'
import './research.css'
const goals = {
  diagnosis: '故障定位',
  plan: '测试规划',
  design: '设计复核',
  report: '报告总结',
  signal: '波形复核',
}
type Props = {
  quick: () => void
  signalTask: boolean
  planTask: boolean
  p: Project
  config: ApiConfig
  mode: Mode
  value?: number
  go: (i: number) => void
  update: (p: Project) => void
  settings: () => void
  locked: (b: boolean) => void
}
export function Research({
  p,
  config: initial,
  mode,
  value,
  go,
  update,
  settings,
  locked,
  quick,
  signalTask,
  planTask,
}: Props) {
  const [config, model] = useState(initial)
  const profiles = presets(initial)
  const [task, choose] = useState<keyof typeof goals>(
      signalTask ? 'signal' : planTask ? 'plan' : 'diagnosis'
    ),
    [question, type] = useState(''),
    [omit, hide] = useState<string[]>(['资料摘录', '测量记录', '器件', '基准对比', '维修记录']),
    [result, set] = useState<Investigation>(),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const rows = useMemo(() => triage(p, mode), [p, mode])
  const evidence = useMemo(() => collect(p, question, mode, value), [p, question, mode, value])
  const groups = [...new Set(evidence.map((r) => r.group))]
  const selected = evidence.filter((r) => !omit.includes(r.group))
  const message = question.trim() || goals[task] + '，请给出下一步和判断依据。'
  async function run() {
    wait(true)
    locked(true)
    fail('')
    set(undefined)
    try {
      const { study } = await api<{ study: Study }>('ai', {
        ...config,
        action: 'review',
        question: message,
        task,
        evidence: selected.map(({ id, text }) => ({ id, text })),
      })
      set({
        study,
        question: message,
        model: caption(config),
        when: new Date().toISOString(),
        evidence: selected,
        steps: p.steps.map((t) => t.id),
      })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
      locked(false)
    }
  }
  const saved = p.investigations || []
  function jump(id: string) {
    if (!result) return
    const i = actionIndex(id, result, p.steps)
    return i >= 0 ? (
      <button className="link" disabled={busy} onClick={() => go(i)}>
        {id} · {stepTitle(p.steps[i])}
        <ChevronRight size={14} />
      </button>
    ) : (
      <small>步骤有变更</small>
    )
  }
  return (
    <div className="research">
      <section>
        <div className="between">
          <h3>
            本地排查 <small>· {sources[mode]}</small>
          </h3>
          <button className="link" onClick={quick} disabled={busy}>
            单次问答
          </button>
        </div>
        <div className="rows">
          {rows.slice(0, 40).map(({ s, row, reason, index }) => (
            <button key={s.id} className="row" disabled={busy} onClick={() => go(index)}>
              <b>{s.point.ref}</b>
              <span className="grow">{stepTitle(s)}</span>
              <small className={row?.verdict === '异常' ? 'error' : ''}>{reason}</small>
              <ArrowRight size={14} />
            </button>
          ))}
        </div>
        {!rows.length && <p>未配置测试项，可先复核连接和资料。</p>}
        {saved.length > 0 && (
          <>
            <h3>已存分析</h3>
            {saved.map((r) => (
              <button className="row" disabled={busy} key={r.when} onClick={() => set(r)}>
                <span>{r.question}</span>
                <small>{new Date(r.when).toLocaleDateString()}</small>
              </button>
            ))}
          </>
        )}
      </section>
      <section>
        <div className="flowBar">
          <Sparkles size={18} />
          <h3>工程分析</h3>
          <button disabled={busy} className="link" onClick={settings}>
            {config.model || '设置模型'}
          </button>
        </div>
        {profiles.length > 0 && (
          <select
            aria-label="分析模型"
            disabled={busy}
            value={profileId(config)}
            onChange={(e) => {
              const v = profiles.find((x) => profileId(x) === e.target.value)
              if (v) model(v)
            }}
          >
            {profiles.map((v) => (
              <option value={profileId(v)} key={profileId(v)}>
                {caption(v)}
              </option>
            ))}
          </select>
        )}
        <div className="pills">
          {(Object.keys(goals) as (keyof typeof goals)[]).map((t) => (
            <button
              key={t}
              disabled={busy}
              className={t === task ? 'chosen' : ''}
              onClick={() => {
                choose(t)
                set(undefined)
              }}
            >
              {goals[t]}
            </button>
          ))}
        </div>
        <textarea
          rows={3}
          aria-label="现象与目标"
          maxLength={2000}
          disabled={busy}
          value={question}
          onChange={(e) => type(e.target.value)}
          placeholder="描述现象、工况或希望验证的问题"
        />
        <small>选择发送范围 · 已选 {selected.length} 条</small>
        <div className="pills">
          {groups.map((g) => (
            <button
              key={g}
              disabled={busy}
              aria-pressed={!omit.includes(g)}
              className={!omit.includes(g) ? 'chosen' : ''}
              onClick={() => hide(omit.includes(g) ? omit.filter((x) => x !== g) : [...omit, g])}
            >
              {g}
            </button>
          ))}
        </div>
        <details>
          <summary>预览发送内容 · {selected.length} 条</summary>
          <p>{message}</p>
          {selected.map((r) => (
            <p key={r.id}>
              <b>{r.id}</b>　{r.text}
            </p>
          ))}
        </details>
        {config.model && config.baseUrl ? (
          <>
            <small>发送至 {config.baseUrl} · 仅分析，不操作设备</small>
            <button className="primary" disabled={busy || !selected.length} onClick={run}>
              {busy ? '分析中…' : '发送分析'}
            </button>
          </>
        ) : (
          <button className="secondary" onClick={settings}>
            连接自己的模型
          </button>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {result && (
          <div className="studyResult" role="status">
            <small>
              模型建议 · {result.model} · {new Date(result.when).toLocaleString()}
            </small>
            <b>{result.question}</b>
            <p>{result.study.summary}</p>
            {result.study.claims.map((r, i) => (
              <article key={i}>
                <small>待验证 · {i + 1}</small>
                <h3>{r.title}</h3>
                <p>{r.why}</p>
                {r.refs.map((id) => (
                  <details key={id}>
                    <summary>查看依据 {id}</summary>
                    <p>{result.evidence.find((x) => x.id === id)?.text}</p>
                  </details>
                ))}
                {r.test && jump(r.test)}
              </article>
            ))}
            {!!result.study.order.length && (
              <>
                <h3>建议顺序</h3>
                {result.study.order.map((id) => (
                  <div key={id}>{jump(id)}</div>
                ))}
              </>
            )}
            {result.study.missing.map((m, i) => (
              <p key={i}>待补充 · {m}</p>
            ))}
            <Critique
              key={result.when}
              config={config}
              result={result}
              save={set}
              busy={busy}
              locked={(v) => {
                wait(v)
                locked(v)
              }}
            />
            {!saved.includes(result) && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  update({
                    ...p,
                    investigations: [result, ...saved.filter((x) => x.when !== result.when)].slice(0, 30),
                  })
                }
              >
                保存分析与依据 · 最近 30 份
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
