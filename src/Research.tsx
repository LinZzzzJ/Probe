import { useState, useMemo, useEffect, useRef } from 'react'
import { ArrowRight, ChevronRight, Sparkles } from 'lucide-react'
import { api, sources, type ApiConfig, type Mode } from './model'
import type { Project } from './storage'
import { stepTitle } from './labels'
import { collect, triage, actionIndex, type Study, type Investigation } from './reasoning'
import { download } from './storage'
import { additional, repeatability, describePrior, journal } from './retest'
import { Critique } from './Critique'
import { caption, profileId, presets } from './profiles'
import './research.css'
const goals = {
  recall: '案例复盘',
  reason: '假设验证',
  netlist: '器件解读',
  diagnosis: '故障定位',
  plan: '测试规划',
  design: '设计复核',
  report: '报告总结',
  signal: '波形复核',
}
type Props = {
  quick: () => void
  signalTask: boolean
  topic?: import('./reasoning').Topic
  planTask: boolean
  preview: (ids: string[]) => void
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
  topic,
  preview,
}: Props) {
  const [config, model] = useState(initial)
  const profiles = presets(initial)
  const [task, choose] = useState<keyof typeof goals>(
      topic?.task ?? (signalTask ? 'signal' : planTask ? 'plan' : 'diagnosis')
    ),
    [question, type] = useState(topic?.question || ''),
    [omit, hide] = useState<string[]>([
      '资料摘录',
      '测量记录',
      '器件',
      '基准对比',
      '维修记录',
      '重复测量',
      '波形统计',
    ]),
    [prior, resume] = useState<Investigation>(),
    [result, set] = useState<Investigation>(),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const rows = useMemo(() => triage(p, mode), [p, mode])
  const stats = useMemo(() => repeatability(p, mode), [p, mode])
  const resultArea = useRef<HTMLElement>(null)
  useEffect(() => {
    resultArea.current?.closest('dialog')?.scrollTo(0, 0)
  }, [result?.when])
  const evidence = useMemo(() => {
    const extra = prior ? additional(p, prior) : topic?.extra || []
    return [...collect(p, question, mode, value).slice(0, 100 - extra.length), ...extra]
  }, [p, question, mode, value, prior, topic])
  const old = prior ? describePrior(prior) : undefined
  const groups = [...new Set(evidence.map((r) => r.group))]
  const selected = evidence.filter((r) => !omit.includes(r.group))
  const missingSignal = !prior && task === 'signal' && !selected.some((x) => x.group === '波形统计')
  const message = question.trim() || (prior ? '复盘新增读数' : goals[task]) + '，请给出下一步和判断依据。'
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
        task: prior ? 'followup' : task,
        prior: old,
        evidence: selected.map(({ id, text, group }) => ({ id, text: group + ' · ' + text })),
      })
      set({
        study,
        recordCount: p.history.length,
        prior: old,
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
  function saveResult(r: Investigation) {
    update({ ...p, investigations: [r, ...saved.filter((x) => x.when !== r.when)].slice(0, 30) })
  }
  const planOk = result?.study.order.every((id) => actionIndex(id, result, p.steps) >= 0)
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
        {stats && (
          <details className="statPanel" open>
            <summary>当前测点 · 重复测量</summary>
            <p>{stats.text}</p>
          </details>
        )}
        {!rows.length && <p>未配置测试项，可先复核连接和资料。</p>}
        {saved.length > 0 && (
          <div className="savedStudies">
            <h3>已存分析</h3>
            {saved.map((r) => (
              <button
                className="row"
                disabled={busy}
                key={r.when}
                onClick={() => {
                  resume(undefined)
                  fail('')
                  set(r)
                }}
              >
                <span>{r.question}</span>
                <small>{new Date(r.when).toLocaleDateString()}</small>
              </button>
            ))}
          </div>
        )}
      </section>
      <section ref={resultArea}>
        {!result && (
          <>
            <div className="flowBar">
              <Sparkles size={18} />
              <h3>模型任务</h3>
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
              {(Object.keys(goals) as (keyof typeof goals)[])
                .filter((t) => !['netlist', 'reason', 'recall'].includes(t) || topic?.task === t)
                .map((t) => (
                  <button
                    key={t}
                    disabled={busy}
                    className={!prior && t === task ? 'chosen' : ''}
                    onClick={() => {
                      resume(undefined)
                      choose(t)
                      set(undefined)
                    }}
                  >
                    {goals[t]}
                  </button>
                ))}
            </div>
            {prior && (
              <div className="statPanel">
                <b>复测复盘 · {prior.model}</b>
                <p>附带原假设和最多 24 条新增记录。可在下方检查发送内容。</p>
              </div>
            )}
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
            {missingSignal && (
              <small>{p.trace ? '请勾选波形统计后再复核。' : '请先从仪器面板导入或采集波形。'}</small>
            )}
            <details>
              <summary>预览发送内容 · {selected.length} 条</summary>
              <p>{message}</p>
              {old && <p>原假设 · {old}</p>}
              {selected.map((r) => (
                <p key={r.id}>
                  <b>{r.id}</b>　{r.group} · {r.text}
                </p>
              ))}
            </details>
            {config.model && config.baseUrl ? (
              <>
                <small>发送至 {config.baseUrl} · 仅分析，不操作设备</small>
                <button
                  className="primary"
                  disabled={
                    busy || missingSignal || !selected.length || (!!prior && omit.includes('新增测量'))
                  }
                  onClick={run}
                >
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
          </>
        )}
        {result && (
          <div className="studyResult" role="status">
            <div className="resultActions">
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  set(undefined)
                  resume(undefined)
                  fail('')
                }}
              >
                ← 返回分析
              </button>
              {!saved.includes(result) ? (
                <button
                  className="saveStudy"
                  disabled={busy}
                  onClick={() => saveResult(result)}
                  title="仅保留最近 30 份"
                >
                  保存分析与依据
                </button>
              ) : (
                <small>已保存</small>
              )}
            </div>
            <small>
              模型建议 · {result.model} · {new Date(result.when).toLocaleString()}
            </small>
            <b>{result.question}</b>
            <p className="studyHeadline">{result.study.summary}</p>
            <div className="resultLinks">
              <button
                className="link"
                onClick={() => download(journal(result), 'Probe-analysis.txt', 'text/plain')}
              >
                导出分析与依据
              </button>
              {!!additional(p, result).length && (
                <button
                  className="link"
                  onClick={() => {
                    resume(result)
                    type('')
                    hide(groups.filter((g) => !['新增测量', '测试项'].includes(g)))
                    set(undefined)
                  }}
                >
                  用新增读数复盘 · {additional(p, result).length} 条
                </button>
              )}
            </div>
            {result.prior && (
              <details>
                <summary>原假设</summary>
                <p>{result.prior}</p>
              </details>
            )}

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
                <div className="between">
                  <h3>建议顺序</h3>
                  <button
                    className="link"
                    disabled={!planOk || busy}
                    onClick={() =>
                      preview(result.study.order.map((id) => p.steps[actionIndex(id, result, p.steps)].id))
                    }
                  >
                    预览测试序列 →
                  </button>
                </div>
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
          </div>
        )}
      </section>
    </div>
  )
}
