import { useState } from 'react'
import { ArrowLeft, Sparkles, ArrowDownToLine, Settings2 } from 'lucide-react'
import { api, type ApiConfig, type Step } from './model'
import { type Driver, type Rack, type BenchStep } from './bench'
import { offers, facts, materialize, verifyStudy, type RunData, type Offer } from './conductor'
import type { Study } from './reasoning'
export type Mentor = {
  project: string
  valid: boolean
  record?: (date: number, value: number, name: string) => void
  config: ApiConfig
  step?: Step
  settings: () => void
  usage: () => void
}
type Props = {
  mentor: Mentor
  readOnly?: boolean
  plan: Rack
  drivers: Driver[]
  run?: RunData
  back: () => void
  accept: (items: BenchStep[]) => void
  lock: (v: boolean) => void
}
const goals = ['核对供电与纹波', '检查时钟频率与占空比', '排查电流和功耗异常']
export function BenchAI({ plan, drivers, run, back, accept, mentor, lock, readOnly }: Props) {
  const { config, step } = mentor
  const [goal, type] = useState(run ? '对照本轮结果，解释异常并给出下一步复测建议。' : goals[0])
  const [attach, check] = useState(false),
    [channels, change] = useState<Record<string, number>>({}),
    [enabled, allow] = useState(plan.slots.map((s) => s.id))
  const [busy, wait] = useState(false),
    [error, note] = useState(''),
    [result, show] = useState<{ study?: Study; items: Offer[] }>(),
    [chosen, select] = useState<string[]>([])
  const list = offers(plan, drivers, goal, channels, enabled)
  const evidence = [
    ...facts(plan, drivers, attach ? step : undefined, run, mentor.project),
    ...list.map(({ id, text }) => ({ id, text })),
  ]
  const ready = !!config.model && !!config.baseUrl
  const review = !!run
  const title = review ? 'AI 复盘' : 'AI 编排'
  function useItems(items: Offer[], study?: Study) {
    show({ study, items })
    select(items.map((i) => i.id))
    note('')
  }
  async function ask() {
    wait(true)
    lock(true)
    note('')
    try {
      const { study } = await api<{ study: Study }>('ai', {
        ...config,
        action: 'review',
        task: review ? 'benchReview' : 'coordinate',
        question:
          (review
            ? '联动复盘 · ' + (run.job.mode === 'demo' ? '演练' : '实机') + ' · ' + run.job.status
            : '联动编排') +
          '\n' +
          goal.trim(),
        evidence,
      })
      useItems(verifyStudy(study, list, run), study)
    } catch (e) {
      note((e as Error).message)
    } finally {
      wait(false)
      lock(false)
    }
  }
  const study = result?.study
  return (
    <div className="runner">
      <div className="planBoard">
        <div className="between">
          <button
            className="link"
            onClick={() => {
              if (result) {
                show(undefined)
                note('')
              } else back()
            }}
            disabled={busy}
          >
            <ArrowLeft size={16} />
            {result ? '修改目标' : '返回联动'}
          </button>
          <small>
            {run ? (run.job.mode === 'demo' ? '演练数据 · 仅作示例' : '实机记录 · 按序采集') : '只生成草稿'}
          </small>
        </div>
        <div className="flowList conductor">
          {result ? (
            <>
              <h2>{study ? '工程建议' : '本地候选'}</h2>
              {study && (
                <>
                  <p className="mentorSummary">{study.summary}</p>
                  {study.claims.map((c, i) => (
                    <details key={i} className="mentorClaim" open={i === 0}>
                      <summary>{c.title}</summary>
                      <p>{c.why}</p>
                      {c.refs.map((id) => (
                        <small key={id}>
                          {id}　{evidence.find((x) => x.id === id)?.text}
                        </small>
                      ))}
                      {c.test && <b>建议检查　{list.find((x) => x.id === c.test)?.text}</b>}
                    </details>
                  ))}
                  {!!study.missing.length && (
                    <div className="benchCare">需确认　{study.missing.join(' · ')}</div>
                  )}
                </>
              )}
              {!!result.items.length && <h3>{review ? '建议复测' : '建议顺序'}</h3>}
              {result.items.map((a, i) => (
                <label className="mentorPick" key={a.id}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(a.id)}
                    onChange={(e) =>
                      select(e.target.checked ? [...chosen, a.id] : chosen.filter((x) => x !== a.id))
                    }
                  />
                  <b>{i + 1}</b>
                  <span>{a.text}</span>
                </label>
              ))}
              {!result.items.length && <p>本轮没有可追加的测量项。</p>}
            </>
          ) : (
            <>
              <h2>
                <Sparkles size={22} /> {title}
              </h2>
              <textarea
                rows={3}
                value={goal}
                disabled={busy}
                maxLength={1200}
                aria-label="联动目标"
                onChange={(e) => type(e.target.value)}
                placeholder="要解决什么问题？"
              />
              {!run && (
                <div className="mentorTags">
                  {goals.map((x) => (
                    <button key={x} disabled={busy} onClick={() => type(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              )}
              <h3>{review ? '可用于复测的仪器' : '参与编排的仪器'}</h3>
              {plan.slots.map((s, i) => {
                const d = drivers.find((x) => x.model === s.model)
                const on = enabled.includes(s.id)
                return (
                  <div className="mentorPick" key={s.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={busy}
                        onChange={(e) =>
                          allow(e.target.checked ? [...enabled, s.id] : enabled.filter((id) => id !== s.id))
                        }
                      />
                      <span>
                        <b>
                          {i + 1}　{s.name}
                        </b>
                        <small>
                          {d?.kind} · {s.model}
                          {on && !list.some((a) => a.slot === s.id) ? ' · 无可选查询' : ''}
                        </small>
                      </span>
                    </label>
                    {d &&
                      d.channels > 1 &&
                      list.some((a) => a.slot === s.id && typeof a.params.channel === 'number') && (
                        <select
                          aria-label={s.name + ' 通道'}
                          disabled={busy}
                          value={channels[s.id] || 1}
                          onChange={(e) => change({ ...channels, [s.id]: Number(e.target.value) })}
                        >
                          {Array.from({ length: d.channels }, (_, i) => (
                            <option key={i} value={i + 1}>
                              CH{i + 1}
                            </option>
                          ))}
                        </select>
                      )}
                  </div>
                )
              })}
              {step && (
                <label className="mentorPick">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={attach}
                    onChange={(e) => check(e.target.checked)}
                  />
                  <span>
                    附上当前测点与判据<small>{step.title}</small>
                  </span>
                </label>
              )}
            </>
          )}
        </div>
      </div>
      <aside className="controlRail">
        <div className="railBody">
          <section className="inspector">
            <div className="between">
              <b>{result && !study ? '本地规则' : config.model || '未设置模型'}</b>
              <button className="link" aria-label="联动模型设置" disabled={busy} onClick={mentor.settings}>
                <Settings2 size={16} />
              </button>
            </div>
            {result ? (
              <p>
                {readOnly
                  ? '当前草稿已变化，本次复盘仅供查看。'
                  : '只追加勾选的步骤。原有步骤会保留，运行前请核对接线、通道和阈值。'}
              </p>
            ) : (
              <>
                <p>
                  {review
                    ? '分析本轮已完成的读数，区分测量条件与可能故障。'
                    : '模型只能推荐设备库中的查询或测量。涉及输出的操作请手动添加。'}
                </p>
                <small>只在点击生成时发送目标和下方资料。不会附带地址、别名、命令与原始返回。</small>
                <details className="mentorData">
                  <summary>查看发送内容 · {evidence.length} 项</summary>
                  {evidence.map((item) => (
                    <small key={item.id}>
                      {item.id}　{item.text}
                    </small>
                  ))}
                </details>
              </>
            )}
            <button className="link" disabled={busy} onClick={mentor.usage}>
              AI 用量 ↗
            </button>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {!list.length && !review && <small>请选中有查询操作的仪器。</small>}
            {result && chosen.length + plan.steps.length > 128 && (
              <small>单次最多 128 步，请减少选择。</small>
            )}
          </section>
        </div>
        <div className="runControls">
          {result ? (
            <>
              <button
                className="primary"
                disabled={readOnly || !chosen.length || chosen.length + plan.steps.length > 128}
                onClick={() => accept(materialize(result.items.filter((a) => chosen.includes(a.id))))}
              >
                <ArrowDownToLine size={16} />
                追加 {chosen.length} 步到草稿
              </button>
              <button className="secondary" onClick={back}>
                返回联动
              </button>
            </>
          ) : (
            <>
              {ready ? (
                <button
                  className="primary"
                  onClick={ask}
                  disabled={busy || !goal.trim() || (!list.length && !review)}
                >
                  <Sparkles size={16} />
                  {busy ? '正在分析…' : review ? '生成复盘' : '生成联动方案'}
                </button>
              ) : (
                <button className="primary" onClick={mentor.settings}>
                  设置 AI 模型
                </button>
              )}
              {!review && (
                <button
                  className="secondary"
                  disabled={busy || !list.length}
                  onClick={() =>
                    useItems(
                      list.filter((a, i) => list.findIndex((x) => x.slot === a.slot) === i).slice(0, 12)
                    )
                  }
                >
                  本地推荐 · 不调用 API
                </button>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
