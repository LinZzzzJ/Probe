import { memories, similar, recallTopic, type Example } from './memory'
import { followLimit, type Follow } from './follow'
import { recent } from './storage'
import { useMemo, useState, useEffect } from 'react'
import { Sparkles, ArrowRight, Check } from 'lucide-react'
import { type Mission, agenda, decide, coachEvidence, unsafeGoal } from './mission'
import { type ApiConfig, type Mode, sources, api, pointName, limits, requiresScope, measures } from './model'
import { type Investigation, type Study, actionIndex } from './reasoning'
import { type Project } from './storage'
import { caption } from './profiles'
import { stepTitle } from './labels'
type Door =
  | 'device'
  | 'specs'
  | 'research'
  | 'usage'
  | 'settings'
  | 'projects'
  | 'report'
  | 'atlas'
  | 'photo'
  | 'edit'
  | 'new'
  | 'topology'
  | 'memory'
  | 'faultTree'
type Props = {
  review: (t: import('./reasoning').Topic) => void
  p: Project
  config: ApiConfig
  mode: Mode
  open: (door: Door) => void
  start: (m: Mission, i: number, enabled: boolean, answer?: Investigation) => void
  follow?: Follow
  stop: () => void
  draft?: string
  saveDraft: (goal: string) => void
  update: (p: Project) => void
  locked: (v: boolean) => void
}
export function Coach({
  p,
  review,
  config,
  mode,
  open,
  start,
  update,
  locked,
  follow,
  stop,
  draft,
  saveDraft,
}: Props) {
  const last = p.mission
  const [auto, automate] = useState(false)
  const [goal, change] = useState(draft ?? last?.goal ?? ''),
    [question, ask] = useState(''),
    [docs, share] = useState(false),
    [agree, check] = useState(false),
    [proof, verify] = useState(''),
    [fresh, reset] = useState(!last),
    [working, wait] = useState(false),
    [err, fail] = useState(''),
    [answer, show] = useState<Investigation>()
  const busy = working || !!follow?.waiting
  function type(x: string) {
    change(x)
    saveDraft(x)
    automate(false)
  }
  const [others, cache] = useState<Example[]>([])
  useEffect(() => {
    recent()
      .then((xs) => cache(xs.filter((x) => x.id !== p.id).flatMap(memories)))
      .catch(() => {})
  }, [p.id])
  const matches = goal.trim() ? similar([...memories(p), ...others], goal).slice(0, 2) : []
  const [help, pick] = useState('')
  const resume =
    !!last &&
    !fresh &&
    last.goal === goal &&
    last.mode === mode &&
    last.order.length === p.steps.length &&
    last.order.every((id) => p.steps.some((s) => s.id === id))
  const m = useMemo<Mission>(
    () => (resume ? last! : { goal, mode, start: p.history.length, order: agenda(p, goal), active: false }),
    [resume, last, goal, mode, p]
  )
  const d = decide(p, m),
    s = p.steps[d.index]
  const input = useMemo(() => coachEvidence({ ...p, current: d.index }, m, docs), [p, m, d.index, docs])
  const query = (
    '调试目标 · ' +
    goal +
    '\n' +
    (help || '下一步指导') +
    ' · ' +
    question +
    '\n当前进度 ' +
    d.passed +
    '/' +
    d.total +
    ' · ' +
    d.reason
  ).slice(0, 1900)
  const danger = unsafeGoal(goal + ' ' + question) || help === '实物不符'
  const ready = !!config.model && !!config.baseUrl
  async function run() {
    wait(true)
    locked(true)
    fail('')
    show(undefined)
    try {
      const result = await api<{ study: Study }>('ai', {
        ...config,
        action: 'review',
        task: 'coach',
        question: query,
        evidence: input.map(({ id, group, text }) => ({ id, text: group + ' · ' + text })),
      })
      const record: Investigation = {
        study: result.study,
        model: caption(config),
        when: new Date().toISOString(),
        question: query,
        steps: p.steps.map((x) => x.id),
        recordCount: p.history.length,
        evidence: input,
      }
      show(record)
      update({ ...p, investigations: [record, ...(p.investigations || [])].slice(0, 30) })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
      locked(false)
    }
  }
  const ids =
    answer?.study.order
      .map((id) => actionIndex(id, answer, p.steps))
      .filter((i) => i >= 0)
      .map((i) => p.steps[i].id) || []
  const order = ids.length ? agenda(p, goal, ids) : m.order
  const proposed = { ...m, order, active: true, proof: undefined, end: undefined }
  const next = decide(p, proposed)
  const finished = d.state === 'verify'
  const valid = !!goal.trim() && !!s && !danger && (p.board.demo || agree)
  function chooseHelp(h: string) {
    pick(h === help ? '' : h)
    show(undefined)
  }
  return (
    <section className="stack tutor">
      <div className="between wrap">
        <small>
          {sources[mode]} · {p.board.name}
        </small>
        <div className="flowBar">
          <button className="link" disabled={busy} onClick={() => open('usage')}>
            AI 用量
          </button>
          <button className="link" onClick={() => open('research')} disabled={busy}>
            工程分析 →
          </button>
        </div>
      </div>
      <div className="tutorLayout">
        <div className="stack">
          <div className="between">
            <h3>想解决什么问题？</h3>
            <button className="link" disabled={busy} onClick={() => open('memory')}>
              工程记忆
            </button>
            <button className="link" disabled={busy} onClick={() => open('faultTree')}>
              故障树 →
            </button>
          </div>
          <textarea
            aria-label="调试目标"
            maxLength={560}
            rows={2}
            placeholder="第一次调板，下载器连不上…"
            value={goal}
            disabled={busy}
            onChange={(e) => {
              type(e.target.value)
              show(undefined)
            }}
          />
          <div className="pills">
            {['首次调板', '无法下载程序', '串口没有数据'].map((x) => (
              <button
                key={x}
                className={goal === x ? 'chosen' : ''}
                disabled={busy}
                onClick={() => {
                  type(x)
                  show(undefined)
                }}
              >
                {x}
              </button>
            ))}
          </div>
          {matches.map(({ row }, i) => (
            <button key={i} className="link" disabled={busy} onClick={() => review(recallTopic(row, goal))}>
              对比旧案例 · {row.mode} · {row.issue.slice(0, 20)} →
            </button>
          ))}
          <div className="between">
            <h3>
              测试计划 · {d.passed} / {d.total}
            </h3>
            {last && !fresh && (
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  reset(true)
                  show(undefined)
                  type('')
                }}
              >
                新任务
              </button>
            )}
          </div>
          <progress max={d.total || 1} value={d.passed} />
          <div className="rows">
            {order.slice(0, 120).map((id, i) => {
              const t = p.steps.find((x) => x.id === id)!
              const recent = p.history
                .slice(m.start, m.end)
                .findLast((r) => r.step.id === id && r.mode === mode)
              return (
                <div className={'row ' + (t === p.steps[next.index] && !finished ? 'now' : '')} key={id}>
                  <b>{recent?.verdict === '通过' ? <Check size={14} /> : i + 1}</b>
                  <span className="grow">{stepTitle(t)}</span>
                  <small>{recent?.verdict || t.point.ref}</small>
                </div>
              )
            })}
          </div>
          {!!ids.length && <small>已按 AI 建议调整同阶段步骤，保留必要检查。请复核顺序。</small>}
          {resume && (
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                stop()
                saveDraft('')
                update({ ...p, mission: undefined })
              }}
            >
              结束任务，保留记录
            </button>
          )}
        </div>
        <div className="stack">
          {resume && follow && <FollowCard follow={follow} stop={stop} />}
          {!s ? (
            <>
              <p>没有可用的测试项。先导入板卡或手动建项。</p>
              <button className="secondary" onClick={() => open(p.board.demo ? 'projects' : 'new')}>
                准备测试
              </button>
            </>
          ) : (
            <>
              <div className="tutorCard">
                <small>{finished ? '功能验收' : next.state === 'pause' ? '需要复核' : '下一步'}</small>
                <h2>{finished ? goal : stepTitle(p.steps[next.index])}</h2>
                <p>{next.reason}</p>
                {!finished && (
                  <>
                    <b>
                      {pointName(p.steps[next.index].point)} ↔ {pointName(p.steps[next.index].ground)}
                    </b>
                    <p>
                      {requiresScope(p.steps[next.index]) ? '示波器' : '万用表'} ·{' '}
                      {measures[p.steps[next.index].quantity].label} · {limits(p.steps[next.index])}
                    </p>
                    <small>{p.steps[next.index].note}</small>
                  </>
                )}
              </div>
              {danger && (
                <p className="error">已暂停引导。请核对实物、风险和设计，必要时由专业人员现场检查。</p>
              )}
              {finished ? (
                <>
                  {m.proof ? (
                    <p>已确认 · {m.proof}</p>
                  ) : (
                    <>
                      <label>
                        说明你实际验证的功能
                        <input
                          placeholder="记录可观察的结果"
                          value={proof}
                          onChange={(e) => verify(e.target.value)}
                          maxLength={500}
                        />
                      </label>
                      <button
                        className="primary"
                        disabled={busy || !proof.trim() || danger}
                        onClick={() => {
                          const done = {
                            ...p,
                            mission: { ...m, proof, end: p.history.length, active: false },
                          }
                          update({
                            ...done,
                            cases: [
                              ...memories({ ...done, cases: [], repairs: [] }),
                              ...(p.cases || []),
                            ].slice(0, 100),
                          })
                          open('report')
                        }}
                      >
                        已确认目标达成
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  {!p.board.demo && (
                    <label className="shareToggle">
                      <input type="checkbox" checked={agree} onChange={(e) => check(e.target.checked)} />
                      已核对版本和操作前提，仅限已确认的低压板卡
                    </label>
                  )}
                  {ready && (
                    <div className="autoConsent">
                      <label className="shareToggle">
                        <input
                          type="checkbox"
                          checked={auto}
                          disabled={busy}
                          onChange={(e) => automate(e.target.checked)}
                        />
                        开始后让 AI 跟进每次读数 · 最多 {followLimit} 次
                      </label>
                      {auto && (
                        <small>
                          记录后发送目标、相关测点与参考端、判据、来源和本轮最近 12 条读数至 {caption(config)}
                          （{config.baseUrl}）。可能收费，不发送附件。可随时停止。
                        </small>
                      )}
                      {resume && !!follow?.left && !auto && <small>重新开始引导将结束上次授权。</small>}
                    </div>
                  )}
                  <button
                    className="primary"
                    disabled={busy || !valid}
                    onClick={() =>
                      start({ ...proposed, reason: next.reason }, next.index, ready && auto, answer)
                    }
                  >
                    {next.state === 'pause' ? '返回测点复核' : resume ? '继续引导' : '按计划开始'}{' '}
                    <ArrowRight size={16} />
                  </button>
                  <div className="pills">
                    {['找不到测点', '没有仪器', '读数不稳', '为什么测', '实物不符'].map((h) => (
                      <button
                        disabled={busy}
                        key={h}
                        className={h === help ? 'chosen' : ''}
                        onClick={() => chooseHelp(h)}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                  {help && (
                    <div className="statPanel">
                      {help === '找不到测点' ? (
                        <>
                          核对正反面，先在同一网络找标注的测试焊盘。
                          <button className="link" onClick={() => open('atlas')}>
                            查看同网位置
                          </button>
                          　
                          <button className="link" onClick={() => open('photo')}>
                            实物对齐
                          </button>
                        </>
                      ) : help === '没有仪器' ? (
                        <>
                          可暂停本项，保留待测状态。请勿用猜测值补齐。
                          <button className="link" onClick={() => open('device')}>
                            检查设备
                          </button>
                        </>
                      ) : help === '读数不稳' ? (
                        '保留重复读数，核对接触、仪器模式及工况，必要时查看波形。'
                      ) : help === '实物不符' ? (
                        '暂停测量，确认板卡版次和装配差异。'
                      ) : (
                        s.basis || '缺少设计依据，请先核实资料。'
                      )}
                    </div>
                  )}
                  {!s.range && (
                    <button className="link" onClick={() => open('specs')}>
                      缺少判据 · 查手册
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="between wrap">
        <h3>
          <Sparkles size={15} /> 让 AI 分析这一步
        </h3>
        <small>{ready ? caption(config) : '本地规划可离线使用'}</small>
      </div>
      <input
        aria-label="追问工程师"
        value={question}
        maxLength={800}
        placeholder="描述刚才的现象，或追问原因"
        disabled={busy}
        onChange={(e) => {
          ask(e.target.value)
          show(undefined)
        }}
      />
      <label className="shareToggle">
        <input
          type="checkbox"
          checked={docs}
          disabled={busy}
          onChange={() => {
            share(!docs)
            show(undefined)
          }}
        />
        附带器件与相关资料摘录
      </label>
      <details>
        <summary>预览目标、测试项与本轮读数 · {input.length} 条</summary>
        <p>{query}</p>
        {input.map((x) => (
          <p key={x.id}>
            {x.id}　{x.group} · {x.text}
          </p>
        ))}
      </details>
      {ready ? (
        <button
          className="secondary"
          onClick={run}
          disabled={busy || !goal.trim() || !input.length || danger}
        >
          {busy ? '正在分析…' : '发送给 ' + config.model}
        </button>
      ) : (
        <button onClick={() => open('settings')} className="secondary">
          连接模型
        </button>
      )}
      {err && <p className="error">{err}</p>}
      {answer && (
        <div role="status" className="stack statPanel">
          <b>模型建议 · 已存入工程分析</b>
          <p>{answer.study.summary}</p>
          {answer.study.claims.map((c, i) => (
            <div key={i}>
              <b>{c.title}</b>
              <p>{c.why}</p>
              {c.refs.map((id) => (
                <details key={id}>
                  <summary>依据 {id}</summary>
                  {answer.evidence.find((x) => x.id === id)?.text}
                </details>
              ))}
            </div>
          ))}
          {answer.study.missing.map((x, i) => (
            <p key={i}>待补充 · {x}</p>
          ))}
        </div>
      )}
    </section>
  )
}
type FollowProps = { follow?: Follow; stop: () => void }
function FollowCard({ follow: f, stop }: FollowProps) {
  if (!f) return null
  const a = f.answer
  return (
    <div role="status" className="followCard">
      <div className="between">
        <b>
          {f.waiting
            ? '正在分析读数…'
            : f.error
              ? '已停止跟进'
              : f.left
                ? 'AI 跟进 · 剩余 ' + f.left + ' 次'
                : '本次建议'}
        </b>
        <button className="link" onClick={stop}>
          {f.waiting || f.left ? '停止跟进' : '收起建议'}
        </button>
      </div>
      {f.error && <small>{f.error} 可继续本地引导。</small>}
      {a && (
        <>
          <p>{a.study.summary}</p>
          <details>
            <summary>查看依据 · {a.model}</summary>
            {a.study.claims.map((c, i) => (
              <div key={i}>
                <b>{c.title}</b>
                <p>{c.why}</p>
                {c.refs.map((id) => (
                  <small key={id}>
                    {id}　{a.evidence.find((x) => x.id === id)?.text}
                  </small>
                ))}
              </div>
            ))}
            {a.study.missing.map((x, i) => (
              <small key={i}>待补充 · {x}</small>
            ))}
          </details>
        </>
      )}
      {f.waiting && <small>本地判定已保存，可停止等待。已发出的请求可能计费。</small>}
    </div>
  )
}
export function TaskStrip({ p, show, follow, stop }: { p: Project; show: () => void } & FollowProps) {
  const m = p.mission
  if (!m) return null
  const d = decide(p, m)
  const heading = m.proof
    ? '功能已确认'
    : d.state === 'verify'
      ? '待验证功能'
      : m.active
        ? '引导中'
        : '任务已暂停'
  const status = follow?.waiting
    ? '正在分析…'
    : follow?.error
      ? '跟进已停'
      : follow?.left
        ? '剩余 ' + follow.left + ' 次'
        : undefined
  const message = m.proof || follow?.error || follow?.answer?.study.summary || d.reason
  return (
    <section className="taskStrip" aria-live="polite">
      <div className="between">
        <button className="missionTitle" onClick={show}>
          <b>
            {heading} · {d.passed}/{d.total}
          </b>
          <span>{m.goal}</span>
        </button>
        {(!!follow?.left || follow?.waiting) && (
          <button className="link" onClick={stop}>
            停止跟进
          </button>
        )}
      </div>
      <button className="missionAdvice" onClick={show}>
        <span>{message}</span>
        <small>
          {status ? 'AI · ' + status + '　' : ''}
          {follow?.answer ? '查看依据' : follow?.error ? '检查详情' : '遇到困难？'} →
        </small>
      </button>
    </section>
  )
}
