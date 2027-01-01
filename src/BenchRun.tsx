import { useEffect, useState } from 'react'
import {
  Sparkles,
  ArrowDown,
  ArrowUp,
  Copy,
  X,
  Play,
  Square,
  ChevronRight,
  FlaskConical,
  PlugZap,
  Plus,
} from 'lucide-react'
import type { Rack, Driver, Op, BenchStep, Values } from './bench'
import {
  describe,
  examplePlan,
  hint,
  moveStep,
  resultLabel,
  type Preview,
  type Latest,
  type Job,
  type BenchMode,
} from './benchPlan'
import { api, pointName, limits as expected, judge } from './model'
import { sameMeasurement, stamp } from './conductor'
import { Telemetry } from './Telemetry'
import { download } from './storage'
const labels: Record<string, string> = {
  value: '数值',
  channel: '通道',
  current: '电流限制',
  voltage: '电压',
  enabled: '使能',
  enable: '使能',
  seconds: '秒',
  count: '次数',
  source: '来源',
  freq_hz: '频率 Hz',
  amp_vpp: '峰峰值 V',
  offset_v: '偏置 V',
  path: '保存路径',
  capture_time_s: '采集时间 s',
  output_dir: '保存目录',
  shape: '波形',
  frequency: '频率',
  measurement_type: '测量方式',
  range_mode: '量程模式',
  range_index: '量程编号',
}
function Field({
  name,
  op,
  driver,
  value,
  set,
}: {
  name: string
  op: Op
  driver: Driver
  value: unknown
  set: (x: unknown) => void
}) {
  const label =
    name === 'value' && op.mode === 'choice' && op.label.startsWith('读取已有测量')
      ? '面板测量编号 MEAS'
      : labels[name] || name
  const [text, change] = useState(JSON.stringify(value, null, 2))
  const [err, note] = useState('')
  const sample = op.params[name]
  const explicit = typeof sample === 'object' && sample !== null
  const choices = name === 'value' && op.choices ? op.choices : undefined
  return (
    <label className="paramField">
      <span>{label}</span>
      {choices ? (
        <select value={String(value ?? '')} onChange={(e) => set(e.target.value || null)}>
          <option value="">请选择</option>
          {choices.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      ) : name === 'channel' && typeof sample === 'number' && driver.channels > 1 && op.mode !== 'native' ? (
        <select value={Number(value)} onChange={(e) => set(Number(e.target.value))}>
          {Array.from({ length: driver.channels }, (_, i) => (
            <option key={i} value={i + 1}>
              CH{i + 1}
            </option>
          ))}
        </select>
      ) : typeof sample === 'boolean' ? (
        <select value={String(value)} onChange={(e) => set(e.target.value === 'true')}>
          <option value="false">关闭</option>
          <option value="true">开启</option>
        </select>
      ) : explicit ? (
        <>
          <textarea
            aria-label={label}
            rows={5}
            value={text}
            onChange={(e) => {
              change(e.target.value)
              try {
                set(JSON.parse(e.target.value))
                note('')
              } catch {
                set(null)
                note('JSON 格式错误')
              }
            }}
          />
          {err && <small className="error">{err}</small>}
        </>
      ) : typeof sample === 'number' || (op.mode === 'number' && name === 'value') ? (
        <input
          type="number"
          step="any"
          value={value === null ? '' : Number(value)}
          onChange={(e) => set(e.target.value === '' ? null : Number(e.target.value))}
        />
      ) : (
        <input value={String(value ?? '')} onChange={(e) => set(e.target.value)} />
      )}
    </label>
  )
}
function Inspector({ s, op, d, apply }: { s: BenchStep; op: Op; d: Driver; apply: (s: BenchStep) => void }) {
  const limits = op.limits?.[Number(s.params.channel || 1) - 1]
  return (
    <section className="inspector">
      <small>
        {d.model} · {op.mode === 'native' ? '专用驱动' : 'VISA'}
      </small>
      <h3>{op.label}</h3>
      {op.sensitive && <div className="benchCare">可能改变设备状态，运行前请核对实际接线与参数。</div>}
      {Object.entries(s.params).map(([k, v]) => (
        <Field
          key={k}
          driver={d}
          op={op}
          name={k}
          value={v}
          set={(x) => apply({ ...s, params: { ...s.params, [k]: x } })}
        />
      ))}
      {limits && (
        <small>
          允许范围 {limits.join(' 至 ')} {op.unit}
        </small>
      )}
      {op.mode === 'query' && <small>返回单位　{op.unit || '按仪器响应'}</small>}
      {(((op.mode === 'query' || (op.mode === 'choice' && op.key.startsWith('measure_'))) &&
        op.unit &&
        !op.unit.includes(',')) ||
        (op.mode === 'native' && /measure_|get_|query_/.test(op.key))) && (
        <>
          <label className="shareToggle">
            <input
              type="checkbox"
              checked={!!s.gate}
              onChange={(e) => apply({ ...s, gate: e.target.checked ? [null, null] : undefined })}
            />
            越界时停止后续步骤
          </label>
          {s.gate && (
            <div className="rangePair">
              {s.gate.map((v, i) => (
                <label key={i}>
                  {i ? '上限' : '下限'} {op.unit}
                  <input
                    type="number"
                    step="any"
                    value={v ?? ''}
                    onChange={(e) =>
                      apply({
                        ...s,
                        gate: s.gate!.map((n, j) =>
                          j === i ? (e.target.value === '' ? null : Number(e.target.value)) : n
                        ),
                      })
                    }
                  />
                </label>
              ))}
            </div>
          )}
        </>
      )}
      <small>操作编号　{op.key}</small>
    </section>
  )
}
import { BenchAI, type Mentor } from './BenchAI'
type Props = {
  mentor: Mentor
  plan: Rack
  drivers: Driver[]
  save: (r: Rack) => void
  add: (id?: string) => void
  identity?: { plan: Rack; preview: Preview }
  restore: boolean
  ai: boolean
  recent?: Latest
  finish: (r: Latest) => void
  lock: (b: boolean) => void
  focus: string
}
export function BenchRun({
  mentor,
  plan: draft,
  identity,
  drivers,
  save,
  add,
  lock,
  focus,
  recent,
  restore,
  ai,
  finish,
}: Props) {
  const prior = restore ? recent : undefined
  const [assistant, assist] = useState(ai)
  const [history, view] = useState<Rack | undefined>(identity?.plan || prior?.plan)
  const plan = history || draft
  const altered = !!history && JSON.stringify(plan) !== JSON.stringify(draft)
  const { steps } = plan
  const [which, select] = useState(focus),
    [mode, choose] = useState<BenchMode>(identity?.preview.mode || prior?.job.mode || 'demo'),
    [busy, wait] = useState(false)
  const [preview, show] = useState<Preview | undefined>(
      identity?.preview || (prior ? { rows: prior.rows, ticket: '', mode: prior.job.mode } : undefined)
    ),
    [job, refresh] = useState<Job | undefined>(prior?.job),
    [msg, note] = useState(''),
    [confirm, check] = useState(false),
    [phrase, type] = useState('')
  const s = steps.find((t) => t.id === which) || steps[0]
  const { slot, d, op } = s ? describe(plan, drivers, s) : {}
  const running = job?.status === 'running',
    sensitive = preview?.rows.some((r) => r.sensitive)
  const completed = job?.events.filter((e) => e.event === 'complete') || []
  const labels: Record<string, string> = {
    success: '执行结束',
    running: '运行中',
    error: '执行中断',
    stopped: '已停止',
    warning: '需要复核',
    unknown: '状态未知',
    verification_failed: '校验失败',
  }
  const live = mode === 'live'
  const board = mentor.step
  const eligible = board && mentor.valid && d && op && sameMeasurement(op, d, board)
  const match =
    eligible &&
    board &&
    s?.target?.project === mentor.project &&
    s.target.step === board.id &&
    stamp(board) === s.target.point
  const [accepted, confirmPoint] = useState('')
  const reading = completed.find((t) => t.index === steps.indexOf(s))
  const verified = reading?.value
  const selectedKey = job?.job + '-' + s?.id
  const [recorded, mark] = useState<string[]>([])
  function bindPoint() {
    if (!board || !s) return
    const target = {
      project: mentor.project,
      step: board.id,
      ref: pointName(board.point),
      reference: pointName(board.ground),
      quantity: board.quantity,
      point: stamp(board),
    }
    edit(steps.map((r) => (r === s ? { ...s, target } : r)))
  }
  useEffect(() => {
    if (job && preview && !running && job.status !== 'unknown') finish({ job, rows: preview.rows, plan })
  }, [job?.job, job?.status])
  function recall(record: Latest) {
    view(record.plan)
    show({ rows: record.rows, ticket: '', mode: record.job.mode })
    refresh(record.job)
    choose(record.job.mode)
    select(record.plan.steps[0]?.id || '')
    note('')
  }
  useEffect(() => {
    if (!running || !job) return
    let liveView = true
    let timer = 0,
      errors = 0
    const poll = async () => {
      try {
        const next = await api<Job>('bench', { action: 'status', job: job.job })
        if (!liveView) return
        errors = 0
        refresh(next)
        note('')
        if (next.status !== 'running') {
          lock(false)
          return
        }
      } catch (e) {
        if (!liveView) return
        if (++errors >= 8) {
          refresh({
            ...job,
            status: 'unknown',
            message: '与本机服务失去联系，运行状态未知。请先现场核对，勿重复启动。',
          })
          note('')
          lock(false)
          return
        }
        note('正在恢复进度，切勿重复启动 · ' + (e as Error).message)
      }
      if (liveView) timer = window.setTimeout(poll, 450)
    }
    void poll()
    return () => {
      liveView = false
      clearTimeout(timer)
    }
  }, [running, job?.job])
  function reset() {
    if (history || job) choose('demo')
    view(undefined)
    show(undefined)
    refresh(undefined)
    note('')
    type('')
    check(false)
  }
  function edit(list: BenchStep[]) {
    reset()
    save({ ...plan, steps: list })
  }
  async function action(kind: 'preview' | 'start' | 'stop') {
    wait(true)
    note('')
    lock(true)
    let active = !!running
    try {
      if (kind === 'preview') {
        check(false)
        type('')
        const p = await api<Preview>('bench', { action: 'preview', plan, mode })
        show(p)
      } else {
        const j = await api<Job>(
          'bench',
          kind === 'start'
            ? { action: 'start', ticket: preview!.ticket, mode, confirmed: true, risk: phrase }
            : { action: 'stop', job: job!.job }
        )
        refresh(j)
        active = j.status === 'running'
      }
    } catch (e) {
      note((e as Error).message)
    } finally {
      wait(false)
      lock(active)
    }
  }
  if (assistant)
    return (
      <BenchAI
        mentor={mentor}
        readOnly={altered}
        plan={plan}
        drivers={drivers}
        run={job && preview ? { job, rows: preview.rows } : undefined}
        back={() => assist(false)}
        lock={lock}
        accept={(items) => {
          edit([...steps, ...items])
          select(items[0].id)
          choose('demo')
          assist(false)
        }}
      />
    )
  return (
    <div className="runner">
      <div className="planBoard">
        <div className="between wrap">
          <h3>
            {job
              ? job.stopping && running
                ? '正等待当前操作结束'
                : labels[job.status] || job.status
              : preview
                ? '核对操作'
                : '联动顺序'}
            　
            <small>
              {job ? completed.length + ' / ' : ''}
              {steps.length} 步
            </small>
          </h3>
          {!preview ? (
            <div className="flowBar">
              {recent && (
                <button className="link" disabled={busy} onClick={() => recall(recent)}>
                  上次记录
                </button>
              )}
              {!!plan.slots.length && (
                <button className="link" disabled={busy} onClick={() => assist(true)}>
                  <Sparkles size={15} />
                  AI 编排
                </button>
              )}
              <button className="link" disabled={busy} onClick={() => add()}>
                <Plus size={15} />
                添加操作
              </button>
            </div>
          ) : (
            <b className={live ? 'error' : 'blue'}>{live ? '实机' : '离线演练'}</b>
          )}
        </div>
        {job && <progress value={completed.length} max={steps.length} />}
        <div className="flowList">
          {job && preview && (
            <Telemetry key={job.job} plan={plan} rows={preview.rows} job={job} select={select} />
          )}
          {!steps.length && (
            <div className="waitBox">
              <FlaskConical size={28} />
              <h3>让多台仪器依次工作</h3>
              <p>先试试电源、万用表与示波器的三步联测。</p>
              <button
                className="primary"
                disabled={busy || plan.slots.length > 29}
                onClick={() => {
                  const e = examplePlan(drivers)
                  save({ slots: [...plan.slots, ...e.slots], steps: e.steps })
                  choose('demo')
                }}
              >
                载入三台仪器示例
              </button>
              <small>示例不含实机地址</small>
            </div>
          )}
          {steps.map((row, i) => {
            const { slot, d, op } = describe(plan, drivers, row)
            const detail = preview?.rows[i]
            const t = job?.events.findLast((t) => t.index === i)
            return (
              <article
                key={row.id}
                className={'flowItem ' + (row === s ? 'marked ' : '') + (t?.status || t?.event || '')}
              >
                <button className="flowHead" disabled={busy} onClick={() => select(row.id)}>
                  <i>{i + 1}</i>
                  <span>
                    <small>
                      {slot?.name || d?.model}
                      {slot?.name !== d?.model ? ' · ' + d?.model : ''}
                    </small>
                    <b>{op?.label || '操作失效'}</b>
                    {Object.keys(row.params).length > 0 && <small>{hint(row.params)}</small>}
                    {row.target && (
                      <small>
                        测点　{row.target.ref} → {row.target.reference}
                      </small>
                    )}
                    {row.gate && (
                      <small>
                        允许区间 · {row.gate.join(' – ')} {op?.unit}
                      </small>
                    )}
                  </span>
                  {job ? (
                    <strong className={t?.status === 'limit' ? 'error' : ''}>
                      {!running && !t
                        ? '未执行'
                        : !running && t?.event === 'start'
                          ? '未完成'
                          : resultLabel(detail!, t)}
                    </strong>
                  ) : op?.sensitive ? (
                    <em>需复核</em>
                  ) : (
                    <ChevronRight size={15} />
                  )}
                </button>
                {!preview && (
                  <div className="rowTools">
                    <button disabled={busy || !i} title="上移" onClick={() => edit(moveStep(steps, i, -1))}>
                      <ArrowUp />
                    </button>
                    <button
                      disabled={busy || i === steps.length - 1}
                      title="下移"
                      onClick={() => edit(moveStep(steps, i, 1))}
                    >
                      <ArrowDown />
                    </button>
                    <button
                      disabled={busy || steps.length >= 128}
                      title="复制步骤"
                      onClick={() => {
                        const b = { ...row, id: crypto.randomUUID() }
                        edit([...steps.slice(0, i + 1), b, ...steps.slice(i + 1)])
                        select(b.id)
                      }}
                    >
                      <Copy />
                    </button>
                    <button
                      disabled={busy}
                      title="删除步骤"
                      onClick={() => edit(steps.filter((x) => x !== row))}
                    >
                      <X />
                    </button>
                  </div>
                )}
                {detail && (
                  <details open={!job && row === s}>
                    <summary>
                      {detail.address || (live ? '本机工作块' : '模拟数据')}{' '}
                      {t?.us ? ' · ' + (t.us / 1000).toFixed(1) + ' ms' : ''}
                    </summary>
                    <pre>{JSON.stringify(detail.params, null, 2)}</pre>
                    {!!detail.commands.length && <pre>{detail.commands.join('\n')}</pre>}
                    {t?.detail && <pre>{t.detail}</pre>}
                  </details>
                )}
              </article>
            )
          })}
        </div>
      </div>
      <aside className="controlRail">
        <div className="railBody">
          {!preview && s && op && d && (
            <fieldset disabled={busy}>
              <button className="link" onClick={() => add(slot?.id)}>
                {slot?.address || '仪器配置'} →
              </button>
              <Inspector
                key={s.id}
                s={s}
                d={d}
                op={op}
                apply={(step) => edit(steps.map((r) => (r.id === step.id ? step : r)))}
              />
              {op.mode === 'query' && op.unit && (
                <button
                  className="link"
                  disabled={steps.length > 124}
                  onClick={() => {
                    const at = steps.indexOf(s)
                    edit([
                      ...steps.slice(0, at + 1),
                      ...Array.from({ length: 4 }, () => ({
                        ...structuredClone(s),
                        id: crypto.randomUUID(),
                      })),
                      ...steps.slice(at + 1),
                    ])
                  }}
                >
                  追加 4 次同点测量
                </button>
              )}
              {(eligible || s.target) && (
                <section className="pointLink">
                  <small>板卡测点</small>
                  {s.target && (
                    <>
                      <b>
                        {s.target.ref} → {s.target.reference}
                      </b>
                      <button
                        className="link"
                        onClick={() => edit(steps.map((r) => (r === s ? { ...s, target: undefined } : r)))}
                      >
                        解除关联
                      </button>
                    </>
                  )}
                  {eligible && board && !match && (
                    <button className="link" onClick={bindPoint}>
                      关联 {pointName(board.point)} → {pointName(board.ground)}
                    </button>
                  )}
                  {board && match && board.range && (
                    <button
                      className="link"
                      onClick={() => edit(steps.map((r) => (r === s ? { ...s, gate: board.range } : r)))}
                    >
                      使用板卡区间 {expected(board)}
                    </button>
                  )}
                </section>
              )}
            </fieldset>
          )}
          {!steps.length && (
            <section className="inspector">
              <h3>联动调试</h3>
              <p>在「我的仪器」选择操作，排好顺序，设置参数和停止条件。</p>
              <small>预览通过后才可确认执行。</small>
            </section>
          )}
          {preview && !job && (
            <section className="inspector">
              <h3>{live ? '确认实机计划' : '演练已就绪'}</h3>
              <p>
                {live
                  ? identity && history
                    ? '只查询这台仪器的标识，核对返回信息后释放连接。不会运行联动草稿。'
                    : '将连接左侧列出的设备。请逐项检查实际地址、工作模式、量程、探头和负载。中止不会自动关闭输出。'
                  : '只用合成数据检查流程和停止条件。不会连接仪器、改变输出或采集真实波形。'}
              </p>
              {live && (
                <>
                  <label className="shareToggle">
                    <input type="checkbox" checked={confirm} onChange={(e) => check(e.target.checked)} />
                    已核对实物、操作顺序和安全条件
                  </label>
                  {sensitive && (
                    <div className="benchCare">
                      本轮可能改变设备状态。逐项检查设置后输入「已核对」
                      <input
                        aria-label="确认敏感操作"
                        value={phrase}
                        onChange={(e) => type(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}
              <small>本次预览仅可执行一次，5 分钟内有效。</small>
            </section>
          )}
          {job && (
            <section className="inspector">
              <h3>{live ? '实机运行' : '模拟运行'}</h3>
              {job.started && <small>{new Date(job.started).toLocaleString()}</small>}
              {!running && (
                <div className="runSummary">
                  <b>
                    {completed.filter((e) => typeof e.value === 'number').length}
                    <small>条数值</small>
                  </b>
                  <b>
                    {completed.filter((e) => e.status === 'limit').length}
                    <small>未达条件</small>
                  </b>
                  <b>
                    {steps.length - completed.length}
                    <small>未完成</small>
                  </b>
                </div>
              )}
              <p>
                {running
                  ? '每项完成后更新结果，可请求停止。'
                  : live
                    ? '请现场确认各仪器输出。执行结束不代表电路合格。'
                    : '仅用于验证流程，未操作硬件。'}
              </p>
              {job.events.find((e) => e.folder)?.folder && (
                <small>本轮目录　{job.events.find((e) => e.folder)?.folder}</small>
              )}
              {!running &&
                live &&
                job.status === 'success' &&
                board &&
                match &&
                d &&
                reading?.at &&
                typeof verified === 'number' && (
                  <div className="pointLink">
                    <small>写入当前测点 · {judge(board, verified)}</small>
                    <b>
                      {pointName(board.point)}　{verified} {op?.unit}
                    </b>
                    {mentor.record ? (
                      <>
                        <label className="shareToggle">
                          <input
                            type="checkbox"
                            checked={accepted === selectedKey}
                            onChange={(e) => confirmPoint(e.target.checked ? selectedKey : '')}
                          />
                          已核对板卡、接线、通道与测量时间
                        </label>
                        <button
                          className="secondary"
                          disabled={accepted !== selectedKey || recorded.includes(selectedKey)}
                          onClick={() => {
                            mentor.record?.(
                              reading.at!,
                              verified,
                              d.model +
                                (typeof s.params.channel === 'number' ? ' CH' + s.params.channel : '') +
                                ' · 联动'
                            )
                            mark([...recorded, selectedKey])
                          }}
                        >
                          {recorded.includes(selectedKey) ? '已记录' : '写入工程记录'}
                        </button>
                      </>
                    ) : (
                      <small>请在真实工程且无活动序列时记录。</small>
                    )}
                  </div>
                )}
              {identity && history && reading?.detail && (
                <details open className="mentorData">
                  <summary>标识查询返回</summary>
                  <pre className="idDisplay">{reading.detail}</pre>
                </details>
              )}
              {job.message && <p className="error">{job.message}</p>}
              {!running && (
                <button
                  className="link"
                  onClick={() =>
                    download(
                      JSON.stringify({ mode, rows: preview?.rows, job }, null, 2),
                      'Probe-run.json',
                      'application/json'
                    )
                  }
                >
                  {live ? '导出运行记录（含地址）' : '导出演练记录'}
                </button>
              )}
            </section>
          )}
          {msg && (
            <p role="alert" className="error">
              {msg}
            </p>
          )}
        </div>
        <div className="runControls">
          {!preview ? (
            <>
              <div className="segment full">
                {(['demo', 'live'] as const).map((m, i) => (
                  <button
                    key={m}
                    disabled={busy}
                    className={m === mode ? 'chosen' : ''}
                    onClick={() => choose(m)}
                  >
                    {i ? <PlugZap size={15} /> : <FlaskConical size={15} />}
                    {i ? '实机' : '演练'}
                  </button>
                ))}
              </div>
              <button className="primary" disabled={busy || !steps.length} onClick={() => action('preview')}>
                {busy ? '校验中…' : live ? '预览实机操作' : '预览演练'}
              </button>
            </>
          ) : running ? (
            <button className="secondary" disabled={busy || job?.stopping} onClick={() => action('stop')}>
              <Square size={14} />
              停止后续操作
            </button>
          ) : (
            <>
              {job && job.status !== 'unknown' && (
                <button className="primary" onClick={() => assist(true)} disabled={busy}>
                  <Sparkles size={16} />
                  AI 复盘
                </button>
              )}
              {!job && (
                <button
                  disabled={busy || (live && (!confirm || (!!sensitive && phrase !== '已核对')))}
                  className="primary"
                  onClick={() => action('start')}
                >
                  <Play size={14} />
                  {live ? '确认执行实机操作' : '开始演练'}
                </button>
              )}
              <button className="secondary" disabled={busy} onClick={reset}>
                返回编辑
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
