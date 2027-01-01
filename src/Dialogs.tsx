import { workbook } from './workbook'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  X,
  ChevronRight,
  RefreshCw,
  Settings2,
  Send,
  FileUp,
  Trash2,
  Folder,
  Download,
  Plus,
} from 'lucide-react'
import {
  api,
  type ApiConfig,
  type DeviceConfig,
  type DeviceStatus,
  type Step,
  type Board,
  type Point,
  type Quantity,
  allPoints,
  measures,
  sources,
  pointName,
  units,
  limits,
  judge,
  pretty,
  csv,
  measurementName,
  samePoint,
  componentLocation,
} from './model'
import { deviation, measurementContext, type nextCheck } from './diagnostics'
import { presets, profileId, caption, forget } from './profiles'
import { stepTitle } from './labels'
import { latestByStep } from './workflow'
import './diagnostics.css'
import { discard, download, parse, recent, type Project, type Alignment, centered } from './storage'

export function Dialog({
  title,
  children,
  close,
  wide = false,
  drawer = false,
  locked = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
  drawer?: boolean
  locked?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    d.querySelector<HTMLInputElement>('[role="combobox"]')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className={drawer ? 'drawer' : wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !locked) close()
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button title="关闭" aria-label="关闭" disabled={locked} onClick={close}>
            <X size={19} />
          </button>
        </header>
        <div className="body">{children}</div>
      </section>
    </dialog>
  )
}
export function DeviceDialog({
  device,
  apply,
  showDemo,
}: {
  device: DeviceConfig
  apply: (d: DeviceConfig) => void
  showDemo: boolean
}) {
  const [d, set] = useState(device),
    [status, check] = useState<DeviceStatus>()
  function load() {
    check(undefined)
    api<DeviceStatus>('status')
      .then((st) => {
        check(st)
        set((d) => ({
          ...d,
          model: st.models.some((m) => m.id === d.model) ? d.model : st.models[0]?.id || '',
        }))
      })
      .catch((e) => check({ available: false, message: e.message, models: [] }))
  }
  useEffect(load, [])
  const chosen = status?.models.find((m) => m.id === d.model)
  return (
    <>
      <div className="segment full">
        {(['demo', 'manual', 'openexp'] as const).map((m) => (
          <button
            className={d.mode === m ? 'chosen' : ''}
            key={m}
            disabled={!showDemo && m === 'demo'}
            onClick={() => set({ ...d, mode: m })}
          >
            {sources[m]}
            {m === 'manual' ? '录入' : m === 'demo' ? '仪表' : ''}
          </button>
        ))}
      </div>
      {d.mode === 'demo' ? (
        <>
          <p>模拟数据仅用于示例板。</p>
          <label>
            模拟场景
            <select
              value={d.fault ? 'low' : 'normal'}
              onChange={(e) => set({ ...d, fault: e.target.value === 'low' })}
            >
              <option value="normal">正常运行</option>
              <option value="low">3.3 V 输出偏低</option>
            </select>
          </label>
        </>
      ) : d.mode === 'manual' ? (
        <p>输入实测值，记录标注为手动。</p>
      ) : (
        <>
          <p className="between">
            {status?.message || '正在检查本地 SDK…'}
            <button title="重新检测" onClick={load}>
              <RefreshCw size={15} />
            </button>
          </p>
          <label>
            仪表型号
            <select value={d.model} onChange={(e) => set({ ...d, model: e.target.value, channel: 1 })}>
              {status?.models.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {chosen?.kind === 'scope' && (
            <label>
              示波器通道
              <select value={d.channel} onChange={(e) => set({ ...d, channel: +e.target.value })}>
                {Array.from({ length: chosen.channels }, (_, i) => (
                  <option key={i} value={i + 1}>
                    CH{i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          {chosen && <small>支持 {chosen.quantities.map((k) => measures[k]?.label).join('、')}</small>}
          <label>
            VISA 资源地址
            <input
              autoComplete="off"
              placeholder="TCPIP0::192.168.1.100::INSTR"
              maxLength={300}
              value={d.resource}
              onChange={(e) => set({ ...d, resource: e.target.value })}
            />
          </label>
          <p>
            {chosen?.kind === 'scope' && '示波器仅返回标量，停采时可能读到旧值。'}
            保存时不连接。读取前请释放仪器占用。
          </p>
        </>
      )}
      <button
        className="primary"
        disabled={
          d.mode === 'openexp' &&
          (!status?.available || !status.models.some((m) => m.id === d.model) || !d.resource.trim())
        }
        onClick={() =>
          apply({
            ...d,
            resource: d.resource.trim(),
            kind: chosen?.kind || 'meter',
            quantities: chosen?.quantities || [],
          })
        }
      >
        应用
      </button>
    </>
  )
}
export function AiDialog({
  config,
  apply,
  ask,
  step,
  reading,
  device,
  previous = false,
  check,
  saveBeforeCheck,
  go,
}: {
  config: ApiConfig
  apply: (a: ApiConfig) => void
  ask: boolean
  step?: Step
  reading?: number
  previous?: boolean
  check?: ReturnType<typeof nextCheck>
  saveBeforeCheck?: boolean
  go?: (i: number) => void
  device: DeviceConfig
}) {
  const [a, set] = useState(config),
    [settings, setup] = useState(!ask)
  const [profiles, refresh] = useState(() => presets(config))
  const [share, include] = useState(true)
  const connected = !!(a.baseUrl.trim() && a.model.trim())
  const context = measurementContext(step, reading, device, previous)
  const state = step && reading !== undefined ? judge(step, reading) : undefined
  const offset = step && deviation(step, reading)
  const [q, question] = useState('')
  const [busy, wait] = useState(false),
    [result, show] = useState(''),
    [error, fail] = useState('')
  function update(p: Partial<ApiConfig>) {
    set({ ...a, ...p })
    show('')
    fail('')
  }
  async function send(test: boolean) {
    wait(true)
    fail('')
    show('')
    try {
      const r = await api<{ answer: string }>('ai', {
        ...a,
        action: test ? 'test' : 'ask',
        question: test ? undefined : q,
        context: test || !share ? undefined : context,
      })
      show(r.answer)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {settings ? (
        <>
          {profiles.length > 0 && (
            <div className="flowBar">
              <select
                aria-label="模型配置"
                disabled={busy}
                value={profiles.some((x) => profileId(x) === profileId(a)) ? profileId(a) : ''}
                onChange={(e) => {
                  const v = profiles.find((x) => profileId(x) === e.target.value)
                  update(v || { provider: 'openai', baseUrl: '', model: '', apiKey: '' })
                }}
              >
                <option value="">新增配置</option>
                {profiles.map((x) => (
                  <option key={profileId(x)} value={profileId(x)}>
                    {caption(x)}
                  </option>
                ))}
              </select>
              <button
                disabled={busy || !profiles.some((x) => profileId(x) === profileId(a))}
                className="link"
                onClick={() => {
                  forget(a)
                  refresh(profiles.filter((x) => profileId(x) !== profileId(a)))
                  update({ baseUrl: '', model: '', apiKey: '' })
                  if (profileId(config) === profileId(a)) apply({ ...a, baseUrl: '', model: '', apiKey: '' })
                }}
              >
                移除配置
              </button>
            </div>
          )}
          <div className="segment full">
            {(['openai', 'anthropic'] as const).map((p) => (
              <button
                key={p}
                disabled={busy}
                className={a.provider === p ? 'chosen' : ''}
                onClick={() => {
                  if (a.provider !== p) update({ provider: p, baseUrl: '', apiKey: '', model: '' })
                }}
              >
                {p === 'openai' ? 'OpenAI 兼容' : 'Anthropic'}
              </button>
            ))}
          </div>
          <label>
            API 地址
            <input
              autoComplete="off"
              disabled={busy}
              value={a.baseUrl}
              placeholder={
                a.provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.anthropic.com/v1'
              }
              onChange={(e) => update({ baseUrl: e.target.value, apiKey: '' })}
            />
          </label>
          <label>
            模型名称
            <input
              autoComplete="off"
              disabled={busy}
              value={a.model}
              placeholder="模型 ID"
              onChange={(e) => update({ model: e.target.value, apiKey: '' })}
            />
          </label>
          <label>
            API Key
            <input
              disabled={busy}
              type="password"
              autoComplete="new-password"
              value={a.apiKey}
              placeholder="本地无认证模型可留空"
              onChange={(e) => update({ apiKey: e.target.value })}
            />
          </label>
          <p>密钥仅本窗口有效。支持本机 HTTP 和远程 HTTPS，测试连接可能计费。</p>
        </>
      ) : (
        <>
          {step && (
            <section className="localFact">
              <small>
                本地判定 · {sources[device.mode]}
                {previous ? ' · 上次记录' : ''}
              </small>
              <h3>{stepTitle(step)}</h3>
              <div className="between">
                <strong>{reading === undefined ? '未测量' : pretty(reading) + ' ' + units(step)}</strong>
                <b className={state === '异常' ? 'error' : state === '通过' ? 'green' : ''}>{state}</b>
              </div>
              <small>
                {pointName(step.point)}　·　范围 {limits(step)}
              </small>
              {offset && <b className="error">{offset}</b>}
              {offset && step.troubleshoot && <p>{step.troubleshoot}</p>}
              {offset && check && (
                <button className="link" disabled={busy} onClick={() => go?.(check.index)}>
                  {saveBeforeCheck ? '记录并回查' : '回查'} {check.title} · {check.point.ref}
                  <ChevronRight size={14} />
                </button>
              )}
            </section>
          )}
          <button
            className="row"
            disabled={busy}
            onClick={() => {
              setup(true)
              show('')
              fail('')
            }}
          >
            <Settings2 size={16} />
            <span>{connected ? a.model : '设置模型'}</span>
            <ChevronRight size={15} />
          </button>
          {connected && (
            <>
              <div className="pills suggestions">
                {[
                  ['判定依据', '这次读数符合设计要求吗？依据是什么？'],
                  ['排查顺序', '按现有测点和读数，建议先核对哪一项？'],
                  ['测量条件', '这个测点需要核实哪些测量条件？'],
                ].map(([label, text]) => (
                  <button
                    key={label}
                    className={q === text ? 'choice' : ''}
                    disabled={busy}
                    onClick={() => question(text)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <textarea
                aria-label="提问"
                placeholder="输入问题"
                maxLength={2000}
                disabled={busy}
                rows={3}
                value={q}
                onChange={(e) => question(e.target.value)}
              />
              {step && (
                <label className="shareToggle">
                  <input
                    type="checkbox"
                    checked={share}
                    onChange={(e) => {
                      include(e.target.checked)
                      show('')
                      fail('')
                    }}
                    disabled={busy}
                  />
                  附带本次测量摘要
                </label>
              )}
              {share && step && (
                <details className="contextPreview">
                  <summary>预览发送内容</summary>
                  <pre>{JSON.stringify(context, null, 2)}</pre>
                </details>
              )}
              <p>发送至 {a.baseUrl}。模型仅提供建议，不能操作仪器。</p>
            </>
          )}
        </>
      )}
      {error && <p className="error">{error}</p>}
      {result && (
        <div className="modelReply" role="status">
          {!settings && <small>模型建议 · {a.model}</small>}
          <div className="answer">{result}</div>
        </div>
      )}
      <footer>
        {settings ? (
          <>
            <button
              disabled={busy || !a.baseUrl || !a.model}
              className="secondary"
              onClick={() => send(true)}
            >
              {busy ? '测试中…' : '测试连接'}
            </button>
            <button
              disabled={busy || (ask && !connected)}
              className="primary"
              onClick={() => {
                apply(a)
                if (ask && a.baseUrl && a.model) {
                  setup(false)
                  show('')
                  fail('')
                }
              }}
            >
              {ask ? '继续' : '保存配置'}
            </button>
          </>
        ) : connected ? (
          <button disabled={busy || !q.trim()} className="primary" onClick={() => send(false)}>
            <Send size={16} />
            {busy ? '分析中…' : '发送'}
          </button>
        ) : null}
      </footer>
      {settings && ask && (
        <button
          className="link"
          onClick={() => {
            set(config)
            setup(false)
            show('')
            fail('')
          }}
        >
          返回本地判定
        </button>
      )}
    </>
  )
}
export function ImportDialog({
  open,
  reset,
  id,
  locked,
}: {
  open: (p: Project) => Promise<void>
  reset: () => void
  id: string
  locked: (v: boolean) => void
}) {
  const [list, items] = useState<Project[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [files, pick] = useState<File[]>([])
  const file = useRef<HTMLInputElement>(null)
  function reload() {
    recent()
      .then(items)
      .catch(() => fail('浏览器未提供本地存储'))
  }
  useEffect(reload, [])
  async function ingest(selected: File[] | Project) {
    wait(true)
    locked(true)
    fail('')
    try {
      await open(Array.isArray(selected) ? await parse(selected) : selected)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      locked(false)
      wait(false)
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        ref={file}
        multiple
        accept=".csv,.tsv,.kicad_pcb,.kicad_sch,.json,.epcb,.esch,.epro,.epro2,.epru,.epcb2,.esch2,.zip,.PcbDoc,.SchDoc,.CSPcbDoc,.CSSchDoc,.PrjPcb,.xml,.ipc2581,.stl,.step,.stp"
        onChange={(e) => pick(Array.from(e.target.files || []))}
      />
      <button
        className="drop"
        disabled={busy}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          pick(Array.from(e.dataTransfer.files))
        }}
        onClick={() => file.current?.click()}
      >
        <FileUp size={28} />
        <b>{files.length ? files.length + ' 个文件' : '选择或拖入文件'}</b>
        <span>{files.length ? files.map((f) => f.name).join('、') : 'PCB、原理图、STEP 或 STL，可多选'}</span>
      </button>
      <p>
        KiCad · 嘉立创 EDA · Altium Designer · CircuitStudio 兼容板文件 · IPC-2581 · 引脚
        CSV。电路文件合计不超过 32 MiB，工程只保存在本机。
      </p>
      <div className="between">
        <a download="Pulse.zip" href="/api/example">
          <Download size={15} /> 下载 KiCad 示例
        </a>
        <button className="primary compact" disabled={!files.length || busy} onClick={() => ingest(files)}>
          {busy ? '载入中…' : '导入工程'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      <h4>本地工程</h4>
      <div className="rows">
        {list.map((p) => (
          <div className="recent" key={p.id}>
            <button disabled={busy} className="row" onClick={() => ingest(p)}>
              <Folder size={17} />
              <span>
                {p.board.name}
                {p.id === id ? ' · 当前' : ''}
              </span>
              <small>{p.history.length} 条记录</small>
            </button>
            {p.id !== id && (
              <button
                title="移除本地工程"
                disabled={busy}
                onClick={async () => {
                  if (confirm('从本机删除此工程及全部记录？')) {
                    await discard(p.id)
                    reload()
                  }
                }}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button disabled={busy} className="link" onClick={reset}>
        <Plus size={16} />
        新建 STM32 示例
      </button>
    </>
  )
}
export function MechanicalDialog({
  file,
  align,
  apply,
}: {
  file?: File
  align?: Alignment
  apply: (f: File | undefined, v: Alignment) => Promise<void>
}) {
  const [f, set] = useState(file),
    [offset, update] = useState(align || centered),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  async function accept(f?: File) {
    wait(true)
    try {
      await apply(f, offset)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <label>
        模型 · STEP / STP / STL
        <input
          type="file"
          accept=".step,.stp,.stl"
          onChange={(e) => {
            if (e.target.files?.[0]) {
              set(e.target.files[0])
              update(centered)
            }
          }}
        />
      </label>
      <p>{f?.name || '尚未加载'} · 模型默认居中，请在 3D 视图核对位置。</p>
      <div className="two">
        {(['x', 'y', 'z', 'angle'] as const).map((k) => (
          <label key={k}>
            {k === 'angle' ? '旋转 (°)' : k.toUpperCase() + ' (mm)'}
            <input
              type="number"
              value={offset[k]}
              onChange={(e) => update({ ...offset, [k]: +e.target.value })}
            />
          </label>
        ))}
      </div>
      <p>板厚按 1.6 mm 估算。遮挡检查只检测垂直射线，不考虑探针直径、斜向操作或未建模零件。</p>
      {error && <p className="error">{error}</p>}
      <footer>
        {file && (
          <button disabled={busy} className="secondary" onClick={() => accept()}>
            移除
          </button>
        )}
        <button className="primary" disabled={!f || busy} onClick={() => accept(f)}>
          {busy ? '正在解析…' : '应用'}
        </button>
      </footer>
    </>
  )
}

export function Editor({
  board,
  step,
  point,
  apply,
}: {
  board: Board
  step?: Step
  point?: Point
  apply: (s: Step) => void
}) {
  const pts = allPoints(board)
  const [title, name] = useState(step?.title || point?.net || ''),
    [quantity, measure] = useState<Quantity>(step?.quantity || 'dc_voltage')
  const [p, signal] = useState(step?.point || point || pts[0]),
    [g, ref] = useState(step?.ground || pts.find((p) => p.net.toUpperCase() === 'GND'))
  const [lo, min] = useState(step?.range?.[0].toString() || ''),
    [hi, max] = useState(step?.range?.[1].toString() || '')
  const [basis, source] = useState(step?.basis || ''),
    [note, instruct] = useState(step?.note || '')
  const [filter, search] = useState('')
  const filtered = pts.filter((a) => pointName(a).toLowerCase().includes(filter.toLowerCase())).slice(0, 350)
  function picker(label: string, value: Point | undefined, choose: (p: Point) => void) {
    const options = value ? [value, ...filtered.filter((p) => !samePoint(p, value))] : filtered
    return (
      <label>
        {label}
        <select
          value={value ? '0' : ''}
          onChange={(e) => {
            const pin = options[+e.target.value]
            choose(pin)
            if (pin.net !== value?.net) {
              min('')
              max('')
              source('')
              instruct('')
              name('')
            }
          }}
        >
          {!value && (
            <option value="" disabled>
              请选择
            </option>
          )}
          {options.map((v, i) => (
            <option value={i} key={i}>
              {pointName(v)} · {v.side === 'top' ? '正' : '背'}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const validRange =
    lo !== '' && hi !== '' && Number.isFinite(+lo) && Number.isFinite(+hi) && +lo <= +hi && basis.trim()
  const ok =
    p &&
    g &&
    p.net !== g.net &&
    pts.some((a) => samePoint(a, p)) &&
    pts.some((a) => samePoint(a, g)) &&
    title.trim() &&
    ((!lo && !hi) || validRange)
  return (
    <>
      <label>
        步骤名称
        <input value={title} maxLength={96} onChange={(e) => name(e.target.value)} />
      </label>
      <label>
        筛选焊盘
        <input
          placeholder="按网络或位号筛选，列出前 350 个"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="two">
        {picker(quantity === 'peak_to_peak' || quantity === 'frequency' ? '信号端' : '红表笔', p, signal)}
        {picker('参考端', g, ref)}
      </div>
      <label>
        测量模式
        <select
          value={quantity}
          onChange={(e) => {
            measure(e.target.value as Quantity)
            min('')
            max('')
            source('')
            instruct('')
            name('')
          }}
        >
          {Object.entries(measures).map(([v, q]) => (
            <option key={v} value={v}>
              {q.label} · {q.unit}
            </option>
          ))}
        </select>
      </label>
      <div className="two">
        <label>
          下限 ({measures[quantity].unit})
          <input type="number" value={lo} onChange={(e) => min(e.target.value)} />
        </label>
        <label>
          上限 ({measures[quantity].unit})
          <input type="number" value={hi} onChange={(e) => max(e.target.value)} />
        </label>
      </div>
      <label>
        判定依据
        <input
          value={basis}
          maxLength={250}
          placeholder="设置范围时必填，如设计规格书章节"
          onChange={(e) => source(e.target.value)}
        />
      </label>
      <label>
        操作条件
        <input
          value={note}
          maxLength={320}
          placeholder="电源、负载、固件等条件"
          onChange={(e) => instruct(e.target.value)}
        />
      </label>
      <p>两端需选不同网络。留空上下限则仅记录。</p>
      <button
        className="primary"
        disabled={!ok}
        onClick={() =>
          apply({
            id: step?.id || crypto.randomUUID(),
            group: step?.group || '自定义',
            point: p,
            ground: g,
            range: validRange ? [+lo, +hi] : undefined,
            title,
            quantity,
            note,
            basis,
          })
        }
      >
        保存步骤
      </button>
    </>
  )
}
export function Report({ session, go }: { session: Project; go: (i: number) => void }) {
  const { steps, board, mission: m } = session
  const [all, choose] = useState(false)
  const active = m && !all ? m : undefined
  const h = active
    ? session.history.slice(active.start, active.end).filter((r) => r.mode === active.mode)
    : session.history
  const recent = latestByStep(h)
  const indices = new Map(steps.map((t, i) => [t.id, i]))
  const results = steps.map((t) => recent.get(t.id))
  return (
    <>
      <h3>{board.name}</h3>
      {m && (
        <div className="segment full reportLinks">
          <button onClick={() => choose(false)} className={!all ? 'chosen' : ''}>
            本轮引导
          </button>
          <button className={all ? 'chosen' : ''} onClick={() => choose(true)}>
            全部记录
          </button>
        </div>
      )}
      {active && (
        <section className="statPanel" style={{ overflowWrap: 'anywhere' }}>
          <small>调试目标 · {sources[active.mode]}</small>
          <h3>{active.goal}</h3>
          <p>{active.proof ? '功能验收 · ' + active.proof : '功能待验证'}</p>
        </section>
      )}
      <p>
        {board.format} · {active ? '本轮' : '全部记录'} · 每步取最新结果
      </p>
      <div className="summary">
        {['通过', '异常', '待确认', '未测'].map((label) => {
          const count = results.filter((r) => (r?.verdict || '未测') === label).length
          return (
            <div key={label} data-verdict={label}>
              <b>
                <svg viewBox="0 0 60 60" aria-hidden="true">
                  <circle cx="30" cy="30" r="26" fill="none" stroke="var(--control)" strokeWidth="4" />
                  {count > 0 && (
                    <circle
                      cx="30"
                      cy="30"
                      r="26"
                      pathLength="100"
                      fill="none"
                      transform="rotate(-90 30 30)"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={(100 * count) / results.length + ' 100'}
                    />
                  )}
                </svg>
                {count}
              </b>
              {label}
            </div>
          )
        })}
      </div>
      <div className="rows">
        {!h.length && <p>暂无记录</p>}
        {[...h].reverse().map((r, i) => (
          <button
            key={i}
            disabled={!indices.has(r.step.id)}
            className="row"
            onClick={() => go(indices.get(r.step.id)!)}
          >
            <div className="grow">
              <b>{stepTitle(r.step)}</b>
              <small>
                {r.step.point.ref} · {sources[r.mode]} · {r.device} ·{' '}
                {new Date(r.when).toLocaleString('zh-CN', { hour12: false })}
              </small>
              {r.auxiliary && (
                <small style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{r.auxiliary}</small>
              )}
              {r.setup && <small style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{r.setup}</small>}
            </div>
            <strong>
              {pretty(r.value)} {units(r.step)}
            </strong>
            <span className={r.verdict === '通过' ? 'green' : r.verdict === '异常' ? 'error' : ''}>
              {r.verdict}
            </span>
          </button>
        ))}
      </div>
      <footer>
        <button disabled={!h.length} className="secondary" onClick={() => window.print()}>
          打印 / PDF
        </button>
        <button
          className="secondary"
          disabled={!h.length}
          onClick={() => {
            const link = document.createElement('a')
            const url = URL.createObjectURL(
              new Blob([new Uint8Array(workbook(session, h, active))], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              })
            )
            link.href = url
            link.download = board.name + '-调试报告.xlsx'
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 20000)
          }}
        >
          Excel
        </button>
        <button
          disabled={!h.length}
          className="primary"
          onClick={() =>
            download(
              csv({ ...session, history: h }, active),
              board.name + (active ? '-引导报告.csv' : '-调试报告.csv')
            )
          }
        >
          <Download size={17} />
          导出 CSV
        </button>
      </footer>
    </>
  )
}
export function Explore({ board, locate }: { board: Board; locate: (p: Point) => void }) {
  const [q, search] = useState(''),
    [module, show] = useState('')
  const groups = [...new Set(board.components.map((c) => c.module))]
  const results = board.components.filter(
    (c) =>
      (!module || c.module === module) &&
      [c.ref, c.value, ...c.pads.map((p) => p.net)].join(' ').toLowerCase().includes(q.toLowerCase())
  )
  return (
    <>
      <h3>{board.name}</h3>
      <p>
        {board.format} · {board.width.toFixed(1)} × {board.height.toFixed(1)} mm · {board.components.length}{' '}
        个元件 · {board.nets.length} 个网络 · 匹配 {board.schematic.matched} 个位号
      </p>
      {!!board.warnings.length && (
        <details>
          <summary>查看 {board.warnings.length} 条导入提示</summary>
          {board.warnings.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </details>
      )}
      <div className="pills">
        {['', ...groups].map((s) => (
          <button key={s} className={module === s ? 'chosen' : ''} onClick={() => show(s)}>
            {s || '全部'}{' '}
            {s ? board.components.filter((c) => c.module === s).length : board.components.length}
          </button>
        ))}
      </div>
      <input placeholder="搜索元件、位号或网络" value={q} onChange={(e) => search(e.target.value)} />
      <div className="rows">
        {!results.length && <p>无匹配元件</p>}
        {results.slice(0, 300).map((c, i) => (
          <button className="row" key={i} onClick={() => locate(componentLocation(c))}>
            <b>{c.ref}</b>
            <span className="grow">{c.value}</span>
            <small>
              {c.module} · {c.side === 'top' ? '正面' : '背面'}
            </small>
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
    </>
  )
}
