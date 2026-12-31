import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  X,
  ChevronRight,
  RefreshCw,
  Settings2,
  Sparkles,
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
  type Session,
  latest,
  measurementName,
  samePoint,
  componentLocation,
} from './model'
import { discard, download, parse, recent, type Project, type Alignment, centered } from './storage'

export function Dialog({
  title,
  children,
  close,
  wide = false,
  locked = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
  locked?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className={wide ? 'wide' : ''}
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
          <button title="关闭" disabled={locked} onClick={close}>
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
          <p>示例数据仅用于体验调试流程。切换到真实工程后，模拟仪表将停用。</p>
          <label>
            模拟场景
            <select
              value={d.fault ? 'low' : 'normal'}
              onChange={(e) => set({ ...d, fault: e.target.value === 'low' })}
            >
              <option value="normal">正常运行</option>
              <option value="low">3.3V 输出偏低</option>
            </select>
          </label>
        </>
      ) : d.mode === 'manual' ? (
        <p>使用独立仪表测量，在工作台输入读数与设计标准比较。记录会注明手动来源。</p>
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
            {chosen?.kind === 'scope' && '示波器读取现有标量。请确认采集已更新，已停止的波形可能是旧数据。'}
            由本机 openEXP 执行单次读取。保存配置不会连接设备。请先释放其他程序对仪表的占用。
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
        应用设置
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
}: {
  config: ApiConfig
  apply: (a: ApiConfig) => void
  ask: boolean
  step?: Step
  reading?: number
  device: DeviceConfig
}) {
  const [a, set] = useState(config),
    [settings, setup] = useState(!ask || !config.model || !config.baseUrl)
  const [q, question] = useState('分析这一步的测量结果，解释判定依据并建议下一步。')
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
      const context = step
        ? {
            step: step.title,
            module: step.group,
            point: step.point.ref,
            reference: pointName(step.ground),
            net: step.point.net,
            instrument: measurementName(step, device),
            mode: measures[step.quantity].label,
            expected: limits(step),
            value: reading,
            unit: units(step),
            status: reading === undefined ? '未测量' : judge(step, reading),
            source: sources[device.mode],
            notes: [step.note, step.basis].filter(Boolean).join(' '),
          }
        : {}
      const r = await api<{ answer: string }>('ai', {
        ...a,
        action: test ? 'test' : 'ask',
        question: test ? undefined : q,
        context: test ? undefined : context,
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
          <div className="segment full">
            {(['openai', 'anthropic'] as const).map((p) => (
              <button
                key={p}
                disabled={busy}
                className={a.provider === p ? 'chosen' : ''}
                onClick={() => update({ provider: p, baseUrl: '', apiKey: '', model: '' })}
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
              placeholder="填写服务商提供的模型 ID"
              onChange={(e) => update({ model: e.target.value })}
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
          <p>
            密钥仅在本次窗口内存中使用。测试连接会发送一条简短请求，可能产生费用。支持本机 HTTP 和远程 HTTPS。
          </p>
        </>
      ) : (
        <>
          <button
            className="row"
            disabled={busy}
            onClick={() => {
              setup(true)
              show('')
              fail('')
            }}
          >
            <Sparkles size={17} />
            {a.model}
            <Settings2 size={16} />
          </button>
          <div className="info">
            {step
              ? step.title +
                '  ·  ' +
                (reading === undefined ? '未测量' : pretty(reading) + ' ' + units(step)) +
                '  ·  ' +
                sources[device.mode]
              : '未选择测量步骤'}
          </div>
          <label>
            向 AI 提问
            <textarea maxLength={2000} rows={3} value={q} onChange={(e) => question(e.target.value)} />
          </label>
          <p>只向 {a.baseUrl} 发送本次问题和当前步骤的测点、读数、仪表类型与判据。模型无权操作设备。</p>
        </>
      )}
      {error && <p className="error">{error}</p>}
      {result && <div className="answer">{result}</div>}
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
              disabled={busy}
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
        ) : (
          <button disabled={busy || !q.trim()} className="primary" onClick={() => send(false)}>
            <Sparkles size={17} />
            {busy ? '分析中…' : '发送并分析'}
          </button>
        )}
      </footer>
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
        accept=".kicad_pcb,.kicad_sch,.json,.epcb,.esch,.epro,.epro2,.epru,.epcb2,.esch2,.zip,.PcbDoc,.SchDoc,.CSPcbDoc,.CSSchDoc,.PrjPcb,.xml,.ipc2581,.stl,.step,.stp"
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
        <b>{files.length ? files.length + ' 份文件已选择' : '选择或拖放工程文件'}</b>
        <span>
          {files.length ? files.map((f) => f.name).join('、') : '可多选 PCB、原理图与 STEP / STL 结构文件'}
        </span>
      </button>
      <p>
        KiCad · 嘉立创 EDA · Altium Designer · CircuitStudio 兼容板文件 · IPC-2581。电路文件合计不超过 32
        MiB，工程只保存在本机。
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
        新建 STM32 示例工程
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
        机械模型 · STEP / STP / STL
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
      <p>
        {f?.name || '尚未加载'} · 默认将包围盒中心与板中心对齐，可沿 X、Y、Z 偏移或绕 Z 轴旋转。请在 3D
        视图核对位置。
      </p>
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
          {busy ? '正在解析…' : '应用到板卡'}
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
      <p>信号与参考端请选择不同网络。上下限都留空时仅记录读数。</p>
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
export function Report({ session, go }: { session: Session; go: (i: number) => void }) {
  const { history: h, steps, board } = session
  const results = steps.map((t) => latest(h, t))
  return (
    <>
      <h3>{board.name}</h3>
      <p>{board.format} · 按当前步骤的最新记录统计。下方保留全部复测与旧版数据。</p>
      <div className="summary">
        {['通过', '异常', '待确认', '未测'].map((label) => (
          <div key={label}>
            <b>{results.filter((r) => (r?.verdict || '未测') === label).length}</b>
            {label}
          </div>
        ))}
      </div>
      <div className="rows">
        {!h.length && <p>尚未记录测量。</p>}
        {[...h].reverse().map((r, i) => (
          <button
            key={i}
            disabled={!steps.some((s) => s.id === r.step.id)}
            className="row"
            onClick={() => go(steps.findIndex((s) => s.id === r.step.id))}
          >
            <div className="grow">
              <b>{r.step.title}</b>
              <small>
                {r.step.point.ref} · {sources[r.mode]} · {r.device} ·{' '}
                {new Date(r.when).toLocaleString('zh-CN', { hour12: false })}
              </small>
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
          disabled={!h.length}
          className="primary"
          onClick={() => download(csv(session), board.name + '-调试报告.csv')}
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
        {!results.length && <p>没有匹配的 PCB 元件。</p>}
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
