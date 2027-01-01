import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Pause,
  SlidersHorizontal,
  Sparkles,
  Save,
  RotateCcw,
  Activity,
  TriangleAlert,
} from 'lucide-react'
import {
  api,
  units,
  limits,
  pointName,
  measures,
  sources,
  type Mode,
  type Step,
  type ApiConfig,
  type RecordEntry,
} from './model'
import { stepTitle, stepNote } from './labels'
import type { Project } from './storage'
import { caption } from './profiles'
import { routed, type Study, type Investigation } from './reasoning'
import { rail } from './topology'
import { rack, inventory, type Rack, type Catalog } from './bench'
import type { Job, Preview } from './benchPlan'
import { Narrator } from './Narrator'
import { scriptFor } from './narration'
import { PilotBoard } from './PilotBoard'
import { runConfirmed } from './pilotRun'
import {
  netDetails,
  powerEstimate,
  savedRound,
  choices,
  explainResult,
  paths,
  actualPoint,
  blankRig,
  demoReadings,
  packet,
  pilotPlan,
  proposal,
  readings,
  turn,
  type Turn,
} from './pilot'
import './pilot.css'
type Draft = {
  selected?: number
  paused?: boolean
  analyses: Investigation[]
  key: string
  goal: string
  history: Turn[]
  saved: number
  proof: string
}
const drafts = new Map<string, Draft>()
type Props = {
  p: Project
  config: ApiConfig
  critic: ApiConfig
  amend: (i?: number) => void
  lock: (v: boolean) => void
  link: (k: 'coach' | 'settings' | 'usage' | 'bench' | 'edit' | 'report' | 'photo' | 'topology') => void
  save: (
    entries: RecordEntry[],
    goal: string,
    proof: string,
    start: number,
    analyses: Investigation[]
  ) => void
}
const reason = (e: unknown) => (e instanceof Error ? e.message : '操作未完成')
export function Pilot({ p, config, critic, lock, link, save, amend }: Props) {
  const steps = routed(p),
    key = JSON.stringify([steps, p.links, p.history.length, p.history.at(-1)?.when])
  const last = drafts.get(p.id),
    d = last?.key === key ? last : undefined
  const resume = d?.history.length ? undefined : savedRound(p)
  const demo = !!p.board.demo
  const [goal, setGoal] = useState(d?.goal || p.mission?.goal || '检查供电与启动'),
    [history, setHistory] = useState<Turn[]>(d?.history || []),
    [saved, setSaved] = useState(d?.saved || 0)
  const [mode, source] = useState<Mode>(d?.history.at(-1)?.entry.mode || (demo ? 'demo' : 'manual'))
  const [proof, confirm] = useState(d?.proof || ''),
    [accepted, accept] = useState(!!d?.proof)
  const [auto, follow] = useState(false),
    [count, account] = useState(0),
    [docs, include] = useState(false),
    [fault, inject] = useState(false)
  const [analyses, saveIdeas] = useState<Investigation[]>(d?.analyses || [])
  const [question, ask] = useState(''),
    [withheld, hold] = useState(!!d?.paused)
  const [pick, choose] = useState<number | undefined>(d?.selected),
    [notice, warn] = useState(''),
    [settings, setup] = useState(false)
  const [input, type] = useState(''),
    [pending, busy] = useState(''),
    [verified, mark] = useState(false)
  const [photo, view] = useState(false),
    [voice, read] = useState(false)
  const [parallel, concurrent] = useState(false)
  const [rig, assign] = useState(blankRig),
    [lib, install] = useState<Catalog>(),
    [job, track] = useState<Job>(),
    [risk, sign] = useState('')
  const [preview, stage] = useState<{ plan: Rack; preview: Preview }>()
  const slots = rack().slots
  useEffect(() => {
    drafts.set(p.id, {
      analyses,
      selected: pick,
      paused: withheld,
      key,
      goal,
      history,
      saved,
      proof: accepted ? proof : '',
    })
  }, [key, p.id, goal, history, saved, accepted, proof, analyses, pick, withheld])
  useEffect(() => {
    if (mode === 'openexp')
      inventory()
        .then(install)
        .catch((e) => warn(reason(e)))
  }, [mode])
  const recent =
    analyses[0]?.recordCount === p.history.length - saved + history.length ? analyses[0] : undefined
  const insight = recent?.study
  const base = paths(p, goal, history)
  const selectable = choices(p, base, history)
  const selected = pick !== undefined && selectable.allowed.includes(pick) ? pick : base.allowed[0]
  const route =
    withheld && base.state === 'ready'
      ? { ...base, state: 'hold', reason: '模型建议先补充证据。请查看下方研判，核实后可恢复本机路线。' }
      : selected !== undefined && !base.allowed.includes(selected)
        ? { ...base, reason: 'AI 建议复测同一点，核实读数能否重现。' }
        : base
  const idx = route.state === 'ready' ? selected : undefined
  const prev = history.at(-1),
    s = idx === undefined ? undefined : steps[idx],
    focus = s || prev?.entry.step
  const actionPanel = useRef<HTMLDivElement>(null)
  const activeItem = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = actionPanel.current,
      item = activeItem.current
    if (panel) panel.scrollTop = 0
    if (item) {
      const list = item.closest<HTMLElement>('.pNav')
      if (list) {
        const box = item.getBoundingClientRect(),
          bounds = list.getBoundingClientRect()
        if (box.top < bounds.top || box.bottom > bounds.bottom)
          list.scrollTop += box.top - bounds.top - (bounds.height - box.height) / 2
      }
    }
  }, [idx, history.length, route.state])
  const live = mode === 'openexp',
    ready = !!(config.model && config.baseUrl),
    good = steps.filter(
      (t) => history.findLast((h) => h.entry.step.id === t.id)?.entry.verdict === '通过'
    ).length
  const act = async (title: string, fn: () => Promise<void>) => {
    if (pending) return
    lock(true)
    busy(title)
    warn('')
    try {
      await fn()
    } catch (e) {
      follow(false)
      warn(reason(e))
    } finally {
      lock(false)
      busy('')
      track(undefined)
    }
  }
  function reset() {
    stage(undefined)
    mark(false)
    type('')
    sign('')
    warn('')
  }
  async function review(next: Turn[], query = '') {
    stage(undefined)
    sign('')
    mark(false)
    busy('AI 研判中')
    const route = choices(p, paths(p, goal, next), next)
    const input = packet(p, goal, next, route, docs)
    if (query.trim()) input.question += '\n现场追问 ' + query.trim().slice(0, 400)
    const { study } = await api<{ study: Study }>('ai', {
      ...config,
      action: 'review',
      task: 'pilot',
      ...input,
    })
    const selection = proposal(study, next, route)
    if (selection !== idx) type('')
    choose(selection)
    hold(route.state === 'ready' && selection === undefined)
    ask('')
    const item: Investigation = {
      question: input.question,
      study,
      model: caption(config),
      steps: p.steps.map((t) => t.id),
      when: new Date().toISOString(),
      recordCount: p.history.length - saved + next.length,
      evidence: input.evidence.map((e) => ({ ...e, group: e.id.startsWith('S') ? '候选测点' : '联动依据' })),
    }
    saveIdeas([item, ...analyses].slice(0, 30))
  }
  async function secondOpinion() {
    if (!recent || !insight) return
    const { study } = await api<{ study: Study }>('ai', {
      ...critic,
      action: 'review',
      task: 'critique',
      question: recent.question + '\n独立寻找反例。至少引用最新测量，不要改变路线。',
      prior: JSON.stringify(insight).slice(0, 5900),
      evidence: recent.evidence.map(({ id, text }) => ({ id, text })),
    })
    if (!study.claims.some((c) => c.refs.includes('E' + history.length)))
      throw Error('复核意见未引用最新测量。')
    saveIdeas([
      { ...recent, review: { study, model: caption(critic), when: new Date().toISOString() } },
      ...analyses.slice(1),
    ])
  }
  function take() {
    void act(live ? (preview ? '仪器采集中' : '准备预览') : '记录中', async () => {
      if (!s || missing) return
      let sample: Turn
      if (mode === 'demo' && demo) sample = turn(s, mode, demoReadings(s, fault))
      else {
        if (demo || !actualPoint(p, s) || !s.range) throw Error('先在工程内确认测点、参考端与判据。')
        if (live && !preview) {
          const plan = pilotPlan(s, slots, lib?.devices || [], rig)
          if (parallel && plan.slots.length > 1) plan.parallel = true
          stage({ plan, preview: await api<Preview>('bench', { action: 'preview', mode: 'live', plan }) })
          mark(false)
          return
        }
        if (!verified) throw Error('请核对现场连接。')
        if (live && preview) {
          const { plan, preview: ticket } = preview
          if (
            plan.slots.some(
              (selected) =>
                !rack().slots.some(
                  (slot) =>
                    slot.id === selected.id &&
                    slot.model === selected.model &&
                    slot.address === selected.address
                )
            )
          ) {
            reset()
            throw Error('仪器地址或型号已变动，请重新预览。')
          }
          reset()
          const result = await runConfirmed(plan, ticket, risk, track)
          sample = { ...turn(s, mode, readings(result, s), result.job.job), parallel: plan.parallel }
        } else {
          if (live || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(input.trim()))
            throw Error('请填写数值，单位见输入框。')
          sample = turn(s, mode, [
            {
              value: Number(input),
              at: Date.now(),
              model: '手动输入',
              unit: units(s),
              label: measures[s.quantity].label,
            },
          ])
        }
      }
      const next = [...history, sample]
      setHistory(next)
      reset()
      hold(false)
      choose(undefined)
      if (auto && count < 8 && ready) {
        account(count + 1)
        if (count === 7) follow(false)
        await review(next)
      }
    })
  }
  function archive(done = false) {
    save(
      history.slice(saved).map((t) => ({
        ...t.entry,
        setup: p.conditions?.setup,
        auxiliary: explainResult(t),
        capture: { job: t.job, parallel: t.parallel, readings: t.readings },
      })),
      goal,
      done || accepted ? proof.trim() : '',
      p.history.length - saved,
      analyses
    )
    setSaved(history.length)
    if (done) accept(true)
  }
  function again() {
    if (history.length > saved && !window.confirm('本轮还有未保存的读数。丢弃并重新开始？')) return
    setSaved(0)
    setHistory([])
    confirm('')
    accept(false)
    follow(false)
    inject(false)
    reset()
    hold(false)
    saveIdeas([])
    ask('')
    choose(undefined)
  }
  const select = (role: 'meter' | 'source' | 'scope', kind: string, optional = false) => {
    const channel = role === 'source' ? 'powerChannel' : 'scopeChannel'
    const choices = slots.filter((x) => lib?.devices.find((t) => t.model === x.model)?.kind === kind)
    return (
      <label>
        {kind}
        {optional ? ' · 可选' : ''}
        <div className="pChoice">
          <select
            value={rig[role]}
            onChange={(e) => {
              assign({ ...rig, [role]: e.target.value })
              reset()
            }}
          >
            <option value="">{optional ? '不采集' : '选择设备'}</option>
            {choices.map((x) => (
              <option value={x.id} key={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          {role !== 'meter' && rig[role] && (
            <>
              CH
              <input
                type="number"
                min={1}
                value={rig[channel] || ''}
                onChange={(e) => {
                  assign({ ...rig, [channel]: +e.target.value })
                  reset()
                }}
              />
            </>
          )}
        </div>
      </label>
    )
  }
  const missing = !!s && !demo && (!s.range || !s.basis?.trim() || !actualPoint(p, s))
  function editTarget(at?: number) {
    if (history.length > saved) archive()
    amend(at)
  }
  const sensitive = preview?.preview.rows.some((r) => r.sensitive)
  const scope = s && ['frequency', 'peak_to_peak'].includes(s.quantity)
  return (
    <div className="pilot" aria-busy={!!pending}>
      <div className="pTools">
        <strong>{goal}</strong>
        {!history.length && resume && (
          <button
            className="link"
            onClick={() => {
              if (
                p.mission!.mode !== 'demo' &&
                !window.confirm('请先确认板卡、工况与上次一致。若已更换器件或供电条件，请开始新一轮。')
              )
                return
              reset()
              setHistory(resume)
              setSaved(resume.length)
              setGoal(p.mission!.goal)
              source(p.mission!.mode)
              follow(false)
              setup(false)
            }}
          >
            接续已保存的 {resume.length} 项
          </button>
        )}
        <span>{sources[mode]}</span>
        <Narrator message={scriptFor(s, prev, route.reason, demo)} automatic={voice} paused={!!pending} />
        <button disabled={!!pending} onClick={() => setup(!settings)} aria-expanded={settings}>
          <SlidersHorizontal size={16} />
          本轮设置
        </button>
        <button
          disabled={
            !!pending ||
            (saved === history.length &&
              !analyses.some(
                (a) =>
                  !(p.investigations || []).some(
                    (x) => x.when === a.when && x.review?.when === a.review?.when
                  )
              ))
          }
          onClick={() => archive()}
        >
          <Save size={16} />
          保存读数
        </button>
        <button aria-label="重新开始" disabled={!!pending} onClick={again}>
          <RotateCcw size={16} />
        </button>
      </div>
      {settings && (
        <fieldset className="pSetup" disabled={!!pending}>
          <label>
            调试目标
            <input
              maxLength={360}
              value={goal}
              disabled={!!history.length}
              onChange={(e) => {
                setGoal(e.target.value)
                reset()
              }}
            />
          </label>
          {demo ? (
            <label className="pCheck">
              <input type="checkbox" checked={fault} onChange={(e) => inject(e.target.checked)} />
              模拟 3.3 V 偏低
            </label>
          ) : (
            <label>
              读数来源
              <select
                value={mode}
                disabled={!!history.length}
                onChange={(e) => {
                  source(e.target.value as Mode)
                  reset()
                }}
              >
                <option value="manual">手动读数</option>
                <option value="openexp">openEXP 联动</option>
              </select>
            </label>
          )}
          <div>
            {ready ? (
              <>
                <label className="pCheck">
                  <input
                    type="checkbox"
                    checked={auto}
                    disabled={count >= 8}
                    onChange={(e) => follow(e.target.checked)}
                  />
                  每次测量后发给 {config.model} · {count}/8
                </label>
                <label className="pCheck">
                  <input type="checkbox" checked={docs} onChange={(e) => include(e.target.checked)} />
                  同网器件与手册摘录
                </label>
              </>
            ) : (
              <button className="link" onClick={() => link('settings')}>
                接入 AI 模型
              </button>
            )}
            <small>发送目标、候选测点、依赖与最近 20 组读数</small>
          </div>
          <label className="pCheck">
            <input type="checkbox" checked={voice} onChange={(e) => read(e.target.checked)} />
            自动朗读步骤
          </label>
          <button className="link" onClick={() => setup(false)}>
            完成
          </button>
        </fieldset>
      )}
      <div className="pDesk">
        <div className="pNav">
          <div className="pBetween">
            <b>测试路线</b>
            <small>
              {good} / {steps.length}
            </small>
          </div>
          <div className="pList">
            {steps.map((step, i) => {
              const verdict = history.findLast((h) => h.entry.step.id === step.id)?.entry.verdict
              return (
                <div
                  key={step.id}
                  ref={i === idx ? activeItem : null}
                  aria-current={i === idx ? 'step' : undefined}
                  className={i === idx ? 'pCurrent' : ''}
                >
                  <i data-result={verdict} aria-label={verdict || '待测'}>
                    {verdict === '通过' ? <Check size={14} /> : verdict ? '!' : i + 1}
                  </i>
                  {stepTitle(step)}
                </div>
              )
            })}
          </div>
          <div className="pLinks">
            {(['bench', 'coach', 'usage', 'report'] as const).map((k, i) => (
              <button key={k} disabled={!!pending} onClick={() => link(k)}>
                {['仪器中心', '工程分析', 'AI 用量', '测试报告'][i]}
                <ArrowRight size={14} />
              </button>
            ))}
          </div>
        </div>
        <div className="pCenter">
          {focus ? (
            <PilotBoard
              key={focus.point.side}
              board={p.board}
              s={focus}
              photo={p.photo}
              enabled={photo}
              toggle={view}
              calibrate={() => link('photo')}
              busy={!!pending}
            />
          ) : (
            <div className="pilotBoard" />
          )}
          <div className="pResults" aria-live="polite">
            {prev ? (
              <>
                <div className="pBetween">
                  <b>刚测过 · {stepTitle(prev.entry.step)}</b>
                  <strong data-result={prev.entry.verdict}>
                    {prev.entry.verdict} · E{history.length}
                  </strong>
                </div>
                {prev.readings.length > 1 && prev.entry.mode === 'demo' && (
                  <small>模拟联动 · {powerEstimate(prev)}</small>
                )}
                {prev.readings.length > 1 && prev.entry.mode !== 'demo' && (
                  <small>
                    {prev.parallel ? '并发' : '顺序'} · 返回相差{' '}
                    {Math.max(...prev.readings.map((t) => t.at)) -
                      Math.min(...prev.readings.map((t) => t.at))}{' '}
                    ms · 非同步　{powerEstimate(prev)}
                  </small>
                )}
                <div className="pMeters">
                  {prev.readings.map((x, i) => (
                    <div key={i}>
                      <small>{x.label}</small>
                      <b>
                        {x.value} <em>{x.unit}</em>
                      </b>
                      <small>
                        {x.model}
                        {x.channel ? ' CH' + x.channel : ''}
                      </small>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <Activity size={22} />
                <b>等待读数</b>
                <small>
                  {demo ? '示例板 · 在本轮设置中可模拟 3.3 V 偏低' : '主读数用于判定，辅助读数用于排查'}
                </small>
              </>
            )}
          </div>
        </div>
        <div className="pAction" ref={actionPanel}>
          <small>
            {s
              ? '步骤 ' + ((idx ?? 0) + 1) + '　/　' + s.group
              : route.state === 'hold'
                ? '暂停测试'
                : '功能验收'}
          </small>
          <h2>
            {s
              ? stepTitle(s)
              : route.state === 'hold'
                ? '需要现场复核'
                : accepted
                  ? '已记录验收结果'
                  : '验证调试目标'}
          </h2>
          <p>{route.reason}</p>
          {s ? (
            <>
              <div className="pPins">
                <div>
                  <i />
                  信号端 <b>{pointName(s.point)}</b>
                </div>
                <div>
                  <i />
                  参考端 <b>{pointName(s.ground)}</b>
                </div>
              </div>
              <div>
                <b>
                  {scope ? '示波器' : '数字万用表'} · {measures[s.quantity].label}
                </b>
                <p>{stepNote(s)}</p>
              </div>
              <div className="pSpec">
                <small>预期范围</small>
                <strong>{limits(s)}</strong>
                {s.basis && <small>{s.basis}</small>}
              </div>
              {missing && (
                <button className="primary" onClick={() => editTarget(idx)} disabled={!!pending}>
                  补充测点与判据 <ArrowRight size={17} />
                </button>
              )}
              {!missing && (
                <>
                  {live && (
                    <fieldset disabled={!!pending}>
                      {!scope && select('meter', '数字万用表')}
                      {(scope || (s.quantity === 'dc_voltage' && rail(s.point.net))) &&
                        select('scope', '示波器', !scope)}
                      {s.quantity === 'dc_voltage' && rail(s.point.net) && select('source', '直流电源', true)}
                      {s.quantity === 'dc_voltage' && rail(s.point.net) && (rig.scope || rig.source) && (
                        <label className="pCheck">
                          <input
                            type="checkbox"
                            checked={parallel}
                            onChange={(e) => {
                              concurrent(e.target.checked)
                              reset()
                            }}
                          />
                          跨仪器并发 · 非硬件同步
                        </label>
                      )}
                      {!slots.length && (
                        <button className="link" onClick={() => link('bench')}>
                          先添加仪器
                        </button>
                      )}
                      {preview && (
                        <>
                          <small>请核对地址、通道和测量命令</small>
                          {preview.preview.rows.map((r) => (
                            <div key={r.index}>
                              <b>
                                {r.model} · {r.label}
                              </b>
                              <small>{r.address}</small>
                              <code>{r.commands.join(' / ')}</code>
                            </div>
                          ))}
                          {sensitive && (
                            <label>
                              输入「已核对」确认仪器设置影响
                              <input value={risk} onChange={(e) => sign(e.target.value)} />
                            </label>
                          )}
                        </>
                      )}
                    </fieldset>
                  )}
                  {mode === 'manual' && (
                    <label>
                      现场读数 · {units(s)}
                      <input value={input} inputMode="decimal" onChange={(e) => type(e.target.value)} />
                    </label>
                  )}
                  {!demo && (!live || preview) && (
                    <label className="pCheck">
                      <input type="checkbox" checked={verified} onChange={(e) => mark(e.target.checked)} />
                      {s.quantity === 'resistance'
                        ? '已确认断电放电、接线和测量模式'
                        : '已核对工况、参考端、各仪器接线与量程'}
                    </label>
                  )}
                  <button
                    className="primary"
                    onClick={take}
                    disabled={
                      !!pending ||
                      !goal.trim() ||
                      (!demo && (!live || !!preview) && !verified) ||
                      (sensitive && risk !== '已核对')
                    }
                  >
                    {pending ||
                      (demo ? '模拟测量' : !live ? '记录读数' : preview ? '确认并采集' : '预览联动')}
                    <ArrowRight size={17} />
                  </button>
                  {job?.status === 'running' && (
                    <small>已返回 {job.events.filter((e) => e.event === 'complete').length} 项</small>
                  )}
                  {job?.status === 'running' && (
                    <button
                      className="link"
                      onClick={() =>
                        api('bench', { action: 'stop', job: job.job }).catch((e) => warn(reason(e)))
                      }
                    >
                      <Pause size={15} />
                      请求停止 · 不切断输出
                    </button>
                  )}
                </>
              )}
            </>
          ) : route.state === 'verify' ? (
            <>
              <label>
                实际功能与复现条件
                <textarea
                  disabled={accepted}
                  maxLength={600}
                  value={proof}
                  onChange={(e) => confirm(e.target.value)}
                />
              </label>
              {accepted ? (
                <button className="primary" disabled={!!pending} onClick={() => link('report')}>
                  查看报告
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!!pending || !proof.trim()}
                  onClick={() => archive(true)}
                >
                  记录{demo ? '模拟' : ''}验收
                </button>
              )}
            </>
          ) : (
            <>
              <TriangleAlert color="var(--warn)" />
              {withheld && base.state === 'ready' && (
                <button
                  className="secondary"
                  disabled={!!pending}
                  onClick={() => {
                    hold(false)
                    choose(undefined)
                    reset()
                  }}
                >
                  已核对，恢复本机路线
                </button>
              )}
              <p>{prev?.entry.step.troubleshoot}</p>
              <button
                disabled={!!pending}
                className="link"
                onClick={() =>
                  demo
                    ? link('coach')
                    : editTarget(
                        prev
                          ? steps.findIndex((item) => item.id === prev.entry.step.id)
                          : steps.length
                            ? 0
                            : undefined
                      )
                }
              >
                {demo ? '查看工程分析' : steps.length ? '检查测试项' : '添加测点'}
              </button>
            </>
          )}
          {notice && <p role="alert">{notice}</p>}
          {focus && (
            <details className="pContext" key={focus.id}>
              <summary>查看电路依据 · {focus.point.net}</summary>
              <NetDetails project={p} step={focus} />
            </details>
          )}
          <div className="pOpinion">
            <div className="pBetween">
              <b>
                <Sparkles size={15} /> {auto ? '自动研判' : 'AI 研判'}
              </b>
              <button
                className="link"
                disabled={!!pending}
                onClick={() =>
                  !ready
                    ? link('settings')
                    : !history.length
                      ? setup(true)
                      : void act('AI 研判中', () => review(history))
                }
              >
                {!ready ? '接入模型' : !history.length ? '设置' : insight ? '重新分析' : '发送分析'}
              </button>
            </div>
            {insight ? (
              <>
                <p>{insight.summary}</p>
                <details>
                  <summary>查看依据 · {recent?.model}</summary>
                  {insight.claims.map((c, i) => (
                    <p key={i}>
                      <b>
                        {c.title} · {c.refs.join(' ')}
                      </b>
                      <br />
                      {c.why}
                    </p>
                  ))}
                  <p>{insight.missing.join(' · ')}</p>
                  {recent?.evidence
                    .filter(
                      (e) =>
                        insight.claims.some((c) => c.refs.includes(e.id)) ||
                        recent.review?.study.claims.some((c) => c.refs.includes(e.id))
                    )
                    .map((e) => (
                      <p key={e.id}>
                        <b>{e.id}</b> {e.text}
                      </p>
                    ))}
                </details>
              </>
            ) : (
              <small>
                {auto
                  ? '每次读数后更新路线'
                  : ready
                    ? '按需发送测点与读数给 ' + config.model
                    : '本机按判据推进'}
              </small>
            )}
            {recent?.review && (
              <details open>
                <summary>交叉复核 · {recent.review.model}</summary>
                <p>{recent.review.study.summary}</p>
                {recent.review.study.claims.map((c, i) => (
                  <p key={i}>
                    {c.title} · {c.why} {c.refs.join(' ')}
                  </p>
                ))}
              </details>
            )}
            {ready && !!history.length && (
              <details>
                <summary>追问与复核</summary>
                <label>
                  补充现场现象
                  <input
                    placeholder="例如，冷启动时才偏低"
                    maxLength={400}
                    value={question}
                    onChange={(e) => ask(e.target.value)}
                  />
                </label>
                <div className="flowBar">
                  <button
                    disabled={!!pending || !question.trim()}
                    className="link"
                    onClick={() => void act('追问中', () => review(history, question))}
                  >
                    发送追问
                  </button>
                  {insight && (
                    <button
                      className="link"
                      disabled={!!pending}
                      onClick={() => void act('交叉复核中', secondOpinion)}
                    >
                      发送原依据与意见给 {caption(critic)} 复核
                    </button>
                  )}
                </div>
              </details>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
function NetDetails({ project, step }: { project: Project; step: Step }) {
  const [view, reveal] = useState(false)
  const facts = view ? netDetails(project, step) : []
  return (
    <div>
      {step.next && <p>前置检查 · {step.next}</p>}
      {step.basis && <p>判据 · {step.basis}</p>}
      {!view ? (
        <button className="link" onClick={() => reveal(true)}>
          查找同网器件与手册
        </button>
      ) : facts.length ? (
        facts.map((text, i) => <p key={i}>{text}</p>)
      ) : (
        <small>没有匹配的条目</small>
      )}
    </div>
  )
}
