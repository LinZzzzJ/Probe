import { useState, useEffect, useMemo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Cpu,
  FileText,
  FolderOpen,
  Gauge,
  Info,
  PanelLeft,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  MessageSquareText,
  PanelRight,
  TriangleAlert,
  X,
  Target,
  PenLine,
} from 'lucide-react'
import type { Group } from 'three'
import {
  demoSession,
  api,
  judge,
  measures,
  limits,
  makeEntry,
  units,
  latest,
  allPoints,
  sources,
  pointName,
  pretty,
  type Point,
  type Step,
  type ApiConfig,
  type DeviceConfig,
  measurementName,
  requiresScope,
  compatible,
  padPoints,
  samePoint,
} from './model'
import { groupTitle, stepTitle, stepNote } from './labels'
import { AppearanceMenu } from './AppearanceMenu'
import { launch } from './launch'
import { Workspace } from './Workspace'
import {
  Editor,
  DeviceDialog,
  ImportDialog,
  MechanicalDialog,
  Dialog,
  Explore,
  AiDialog,
  Report,
} from './Dialogs'
import { save, project, recent, centered, type Project, type Alignment } from './storage'
import { loadMechanical } from './mechanical'
import { dispose } from './renderer'
import './style.css'

type Panel =
  | 'projects'
  | 'device'
  | 'settings'
  | 'ai'
  | 'explore'
  | 'report'
  | 'mechanical'
  | 'edit'
  | 'new'
  | 'details'
  | 'read'
  | 'point'
  | 'reset'
const titles: Record<Panel, string> = {
  projects: '工程管理',
  device: '仪器设置',
  settings: '模型设置',
  ai: 'AI 助手',
  explore: '电路浏览',
  report: '调试报告',
  mechanical: '机械结构',
  new: '添加步骤',
  edit: '编辑步骤',
  details: '测试依据',
  read: '核对接线',
  point: '测点详情',
  reset: '开始新一轮测试',
}
const emptyConfig: ApiConfig = { provider: 'openai', baseUrl: '', model: '', apiKey: '' }
function settings() {
  try {
    const raw = JSON.parse(localStorage.getItem('probe-api') || '{}')
    return { ...emptyConfig, ...raw, apiKey: '' } as ApiConfig
  } catch {
    return emptyConfig
  }
}
function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null
  const low = Math.min(...points),
    spread = Math.max(1e-12, Math.max(...points) - low)
  const path = points
    .map((x, i) => (i ? 'L' : 'M') + (i * 285) / (points.length - 1) + ' ' + (38 - ((x - low) * 30) / spread))
    .join('')
  return (
    <svg className="wave" viewBox="0 0 288 51" preserveAspectRatio="none" aria-label="近期读数趋势">
      <defs>
        <linearGradient id="a" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#358fff" stopOpacity=".21" />
          <stop offset="1" stopColor="#358fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + 'L285 51L0 51Z'} fill="url(#a)" />
      <path
        d={path}
        fill="none"
        stroke="#2e86ff"
        strokeWidth="1.9"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx="285" cy={38 - ((points.at(-1)! - low) * 30) / spread} r="2.8" fill="#1377fb" />
    </svg>
  )
}
function samples(base: number, tick: number) {
  const diff = base > 1e6 ? 6 : base > 100 ? 3 : 0.0018
  return Array.from({ length: 82 }, (_, i) => {
    const v = i + tick
    const value =
      base +
      diff *
        (Math.sin(0.23 * v) * 0.42 +
          Math.sin(v * 1.84) * 0.3 +
          Math.sin(v * 0.91) * 0.28 +
          Math.cos(v * 0.11) * 0.43 +
          Math.sin(v * 16.41) * 0.2)
    return value
  })
}
function Sidebar({ p, open, go }: { p: Project; open: (x: Panel) => void; go: (i: number) => void }) {
  const n = p.steps.length,
    completed = p.steps.filter((s) => latest(p.history, s)).length
  const [hide, toggle] = useState<string[]>([])
  useEffect(() => {
    toggle((h) => h.filter((g) => g !== p.steps[p.current]?.group))
    document.querySelector('.item.selected')?.scrollIntoView({ block: 'nearest' })
  }, [p.current, p.id])
  return (
    <aside className="left">
      <div className="progress">
        <div className="between">
          <h2>
            测试流程{' '}
            <span title="已完成">
              {completed} / {n}
            </span>
          </h2>
          <button title="添加步骤" disabled={!p.board.components.length} onClick={() => open('new')}>
            <Plus size={17} />
          </button>
        </div>
        <div className="rail">
          <i style={{ width: (n ? (completed / n) * 100 : 0) + '%' }} />
        </div>
      </div>
      <div className="stepList">
        {[...new Set(p.steps.map((s) => s.group))].map((g) => (
          <div className="group" key={g}>
            <button
              className="section"
              onClick={() => toggle((h) => (h.includes(g) ? h.filter((s) => s !== g) : [...h, g]))}
            >
              {hide.includes(g) ? <ChevronRight /> : <ChevronDown />}
              {groupTitle(g)}
            </button>
            {!hide.includes(g) &&
              p.steps.map((s, i) => {
                if (s.group !== g) return null
                const done = latest(p.history, s),
                  selected = i === p.current
                const cls =
                  done?.verdict === '通过'
                    ? 'passed'
                    : done?.verdict === '异常'
                      ? 'failed'
                      : done
                        ? 'unknown'
                        : ''
                return (
                  <button
                    className={'item ' + (selected ? 'selected ' : '') + cls}
                    key={s.id}
                    onClick={() => go(i)}
                    aria-current={selected ? 'step' : undefined}
                    title={s.title}
                  >
                    <i>
                      {done?.verdict === '通过' ? (
                        <Check strokeWidth={3} />
                      ) : done?.verdict === '异常' ? (
                        '!'
                      ) : done ? (
                        '?'
                      ) : (
                        i + 1
                      )}
                    </i>
                    <span>{stepTitle(s)}</span>
                  </button>
                )
              })}
          </div>
        ))}
        {!n && <p>暂无步骤，请核对焊盘后添加。</p>}
      </div>
      <div className="sideFoot">
        <button onClick={() => open('projects')}>
          <FolderOpen size={17} />
          导入工程
        </button>
        <button title="新一轮测试" onClick={() => open('reset')}>
          <RotateCcw size={17} />
        </button>
      </div>
    </aside>
  )
}
function Workbench({
  initial,
  initialShell,
  warning,
  onReady,
}: {
  initial: Project
  initialShell?: Group
  warning: string
  onReady: () => void
}) {
  // Workspace draws its first frame in a layout effect before this effect runs.
  useEffect(onReady, [onReady])
  const [p, store] = useState(initial),
    [panel, setPanel] = useState<Panel>(),
    [device, setDevice] = useState<DeviceConfig>({
      mode: initial.mode === 'demo' ? 'demo' : 'manual',
      model: 'DM3068',
      resource: '',
      fault: false,
      kind: 'meter',
      channel: 1,
      quantities: [],
    })
  const [config, configure] = useState(settings),
    [shell, model] = useState(initialShell),
    [focus, expand] = useState(false),
    [left, toggleLeft] = useState(false),
    [hideList, foldList] = useState(false),
    [hideGuide, foldGuide] = useState(false),
    [saveState, saved] = useState('保存中')
  const [found, locate] = useState<Point>(),
    [pin, selectPin] = useState<Point>(),
    [busy, wait] = useState(false),
    [err, fail] = useState(''),
    [toast, notify] = useState(warning)
  const [manual, type] = useState(''),
    [hardware, reading] = useState<number>(),
    [tick, time] = useState(0)
  const { steps, current, board, history } = p
  const s = steps[current] as Step | undefined
  const demo = device.mode === 'demo',
    live = device.mode === 'openexp',
    fault = device.fault && s?.point.net === '3V3'
  const signal = useMemo(
    () => (s?.sample !== undefined && demo ? samples(fault ? 1.82 : s.sample, tick) : []),
    [s, tick, demo, fault]
  )
  const value = demo
    ? signal.length
      ? Number(signal.at(-1)!.toFixed(s?.sample! > 100 ? 0 : 3))
      : undefined
    : live
      ? hardware
      : manual.trim() && Number.isFinite(+manual)
        ? +manual
        : undefined
  const verdict = s && value !== undefined ? judge(s, value) : undefined
  const last = s ? latest(history, s) : undefined
  useEffect(() => {
    if (!demo) return
    const timer = window.setInterval(() => time((n) => n + 1), 750)
    return () => clearInterval(timer)
  }, [demo])
  useEffect(() => {
    let active = true
    saved('保存中')
    save(p).then(
      () => {
        if (active) saved('已保存')
      },
      () => {
        if (!active) return
        saved('未保存')
        notify('本机保存失败，请导出记录并检查空间。')
      }
    )
    return () => {
      active = false
    }
  }, [p])
  useEffect(
    () => () => {
      if (shell) dispose(shell)
    },
    [shell]
  )
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => notify(''), 4200)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !panel) {
        expand(false)
        toggleLeft(false)
        locate(undefined)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel])
  function clear() {
    reading(undefined)
    type('')
    fail('')
  }
  function close() {
    if (!busy) {
      setPanel(undefined)
      fail('')
    }
  }
  function open(x: Panel) {
    fail('')
    setPanel(x)
    toggleLeft(false)
  }
  function go(i: number) {
    if (i < 0 || i >= steps.length) return
    foldGuide(false)
    notify('')
    clear()
    store({ ...p, current: i })
    locate(undefined)
    toggleLeft(false)
    close()
  }
  function pick(pt: Point) {
    selectPin(pt)
    open('point')
  }
  async function useProject(next: Project) {
    const loaded = await aligned(next.file, next.offset)
    model(loaded)
    foldGuide(false)
    locate(undefined)
    selectPin(undefined)
    clear()
    expand(false)
    const mode = next.mode === 'demo' && next.board.demo ? 'demo' : 'manual'
    setDevice({ ...device, mode, fault: false })
    store({ ...next, mode })
    setPanel(next.board.demo ? undefined : 'explore')
  }
  function applyDevice(d: DeviceConfig) {
    setDevice(d)
    clear()
    const i = d.mode === 'demo' && d.fault ? steps.findIndex((t) => t.point.net === '3V3') : -1
    store({ ...p, mode: d.mode, current: i >= 0 ? i : current })
    locate(undefined)
    close()
  }
  function record() {
    if (!s || value === undefined || found || !valid || !allowed) return
    const entry = makeEntry(s, value, device.mode, measurementName(s, device))
    const entries = [...history, entry]
    const next = steps.findIndex((t, i) => i > current && !latest(entries, t))
    const missing = steps.findIndex((t) => !latest(entries, t))
    const stay = entry.verdict === '异常'
    const checkBack = steps.findIndex((t) => t.next === s.title && latest(entries, t)?.verdict === '异常')
    const index = stay
      ? current
      : checkBack >= 0
        ? checkBack
        : next >= 0
          ? next
          : missing >= 0
            ? missing
            : current
    store({ ...p, current: index, history: entries })
    locate(undefined)
    if (stay) {
      if (live) reading(undefined)
      notify('已记录异常')
      return
    }
    clear()
    if (missing < 0 && checkBack < 0) open('report')
    else
      notify(
        (checkBack >= 0 ? '请复测异常项 · ' : '') +
          '已记录 ' +
          s.title +
          ' · ' +
          pretty(value) +
          ' ' +
          units(s)
      )
  }
  async function measure() {
    if (!s || busy || found || !valid || !compatible(s, device)) return
    wait(true)
    fail('')
    reading(undefined)
    try {
      const r = await api<{ value: number; quantity: string; unit: string; model: string; channel?: number }>(
        'measure',
        {
          model: device.model,
          resource: device.resource,
          quantity: s.quantity,
          confirmed: true,
          ...(device.kind === 'scope' ? { channel: device.channel } : {}),
        }
      )
      if (
        !Number.isFinite(r.value) ||
        r.unit !== units(s) ||
        r.quantity !== s.quantity ||
        r.model !== device.model ||
        (device.kind === 'scope' && r.channel !== device.channel)
      )
        throw Error('返回数据与当前仪表或模式不匹配。')
      reading(r.value)
      setPanel(undefined)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const m = s && measures[s.quantity]
  const allowed = s && compatible(s, device)
  const scope = s && (requiresScope(s) || (live && device.kind === 'scope' && allowed))
  const display =
    value === undefined
      ? '—'
      : Math.abs(value) >= 100
        ? pretty(value)
        : demo
          ? value.toFixed(3)
          : pretty(value)
  const pins = useMemo(() => allPoints(board), [board])
  const valid =
    !!s?.ground &&
    s.ground.net !== s.point.net &&
    pins.some((a) => samePoint(s.point, a)) &&
    pins.some((a) => samePoint(s.ground!, a))
  const problem = verdict === '异常'
  const content: Partial<Record<Panel, () => ReactNode>> = {
    projects: () => (
      <ImportDialog
        open={useProject}
        id={p.id}
        locked={wait}
        reset={() => useProject(project(demoSession(), 'demo'))}
      />
    ),
    explore: () => (
      <Explore
        board={board}
        locate={(pt) => {
          clear()
          locate(pt)
          close()
        }}
      />
    ),
    device: () => <DeviceDialog device={device} apply={applyDevice} showDemo={!!board.demo} />,
    mechanical: () => (
      <MechanicalDialog
        file={p.file}
        align={p.offset}
        apply={async (file, offset) => {
          wait(true)
          try {
            const newModel = await aligned(file, offset)
            model(newModel)
            store({ ...p, file, offset })
            setPanel(undefined)
            notify(file ? '已载入结构，请核对 3D 位置' : '已移除结构')
          } finally {
            wait(false)
          }
        }}
      />
    ),
    report: () => <Report session={p} go={go} />,
    ai: () => (
      <AiDialog
        config={config}
        ask
        apply={applyConfig}
        step={found ? undefined : s}
        reading={found ? undefined : value}
        device={device}
      />
    ),
    settings: () => <AiDialog config={config} ask={false} apply={applyConfig} step={s} device={device} />,
    edit: () => edit(s),
    new: () => edit(),
    read: () =>
      s && (
        <>
          <h3>
            {measurementName(s, device)} · {m?.code}
          </h3>
          <p>{device.resource}</p>
          <div className="info">
            {pointName(s.point)} → {pointName(s.ground)}
          </div>
          <p>
            {s.note} {s.quantity === 'resistance' && '测阻前须断电、放电并核实无电压。'}
            {device.kind === 'scope' && '请先核实参考端的隔离与接地要求，所选通道、探头倍率和波形状态。'}
            请核实板卡版本、仪表输入限制、接线和面板模式。确认后 openEXP
            将核对型号与功能并查询一次，可能改变仪表读数状态。
          </p>
          {board.demo && <p className="error">这是示例工程。请确认实物与示例一致，或先导入真实设计。</p>}
          {err && <p className="error">{err}</p>}
          <button disabled={busy} className="primary" onClick={measure}>
            {busy ? '读取中…' : '已核对，读取一次'}
          </button>
        </>
      ),
    details: () =>
      s && (
        <>
          <h3>
            {s.title} · {limits(s)}
          </h3>
          <p>{s.basis || '未设标准，仅记录读数。'}</p>
          <p>{s.note}</p>
          <p>{s.troubleshoot}</p>
          <div className="info">
            {pointName(s.point)} · X {s.point.x.toFixed(2)} / Y {s.point.y.toFixed(2)} mm
          </div>
          {last && (
            <p>
              最近记录 · {pretty(last.value)} {units(last.step)} · {sources[last.mode]} · {last.verdict}
            </p>
          )}
          {!board.demo && (
            <button className="primary" onClick={() => open('edit')}>
              编辑步骤
            </button>
          )}
        </>
      ),
    point: () =>
      pin && (
        <>
          <h3>{pointName(pin)}</h3>
          <p>
            {pin.side === 'top' ? '正面' : '背面'} · X {pin.x.toFixed(2)} mm · Y {pin.y.toFixed(2)} mm
          </p>
          {steps.map(
            (t, i) =>
              samePoint(t.point, pin) && (
                <button key={t.id} className="row" onClick={() => go(i)}>
                  转到 {t.title}
                  <ChevronRight size={16} />
                </button>
              )
          )}
          <p>{pin.component ? '器件中心 · 选择焊盘查看测点' : '同网络的可选位置需按设计与实物确认。'}</p>
          <div className="pills">
            {pin.component
              ? board.components
                  .filter((c) => c.ref === pin.ref && c.x === pin.x && c.y === pin.y)
                  .flatMap(padPoints)
                  .map((t, i) => (
                    <button key={i} onClick={() => selectPin(t)}>
                      {pointName(t)}
                    </button>
                  ))
              : pins
                  .filter((t) => t.net === pin.net && !samePoint(t, pin))
                  .slice(0, 48)
                  .map((t, i) => (
                    <button key={i} onClick={() => selectPin(t)}>
                      {t.ref}
                    </button>
                  ))}
          </div>
          <footer>
            <button
              className="secondary"
              onClick={() => {
                clear()
                locate(pin)
                close()
              }}
            >
              单独定位
            </button>
            {!board.demo && !pin.component && (
              <button className="primary" onClick={() => open('new')}>
                新建步骤
              </button>
            )}
          </footer>
        </>
      ),
    reset: () => (
      <>
        <p>复制工程和步骤。原工程保留全部记录。</p>
        <button
          className="primary"
          onClick={() => {
            store({
              ...p,
              id: crypto.randomUUID(),
              current: 0,
              history: [],
              board: { ...board, name: board.name + ' · 复测' },
            })
            clear()
            locate(undefined)
            close()
          }}
        >
          开始新一轮
        </button>
      </>
    ),
  }
  function applyConfig(a: ApiConfig) {
    configure(a)
    const { provider, model, baseUrl } = a
    if (!/[?#@]/.test(baseUrl))
      try {
        localStorage.setItem('probe-api', JSON.stringify({ provider, model, baseUrl }))
      } catch {}
    if (panel === 'settings' || !model || !baseUrl) {
      close()
      notify('模型设置已更新')
    }
  }
  function edit(step?: Step) {
    if (board.demo)
      return (
        <p>
          示例测点只读。导入工程后可编辑。
          <button className="link" onClick={() => open('projects')}>
            导入工程
          </button>
        </p>
      )
    return (
      <Editor
        board={board}
        step={step}
        point={step ? undefined : pin}
        apply={(t) => {
          const index = step ? current : steps.length
          const copy = [...steps]
          copy[index] = step && last ? { ...t, id: crypto.randomUUID() } : t
          store({ ...p, steps: copy, current: index })
          clear()
          selectPin(undefined)
          locate(undefined)
          close()
        }}
      />
    )
  }
  return (
    <main>
      <header className="bar">
        <div className="brand">
          <button className="hamb" title="测试流程" aria-label="测试流程" onClick={() => toggleLeft(!left)}>
            <PanelLeft size={18} />
          </button>
          <button
            className="brand-mark"
            title="重播启动动画"
            aria-label="重播启动动画"
            onClick={() => void launch()}
          >
            <img src="/probe.svg?v=1.1.0" alt="" />
          </button>
          <b>Probe</b>
          <button
            className="foldLeft"
            aria-pressed={!hideList}
            aria-label="测试流程"
            title="测试流程"
            onClick={() => {
              expand(false)
              foldList(!hideList)
            }}
          >
            <PanelLeft size={17} />
          </button>
          <em />
          <button className="project" onClick={() => open('projects')} title="切换工程">
            <span>{board.name}</span>
            {board.demo && <small>Rev A</small>}
            <ChevronDown size={14} />
          </button>
        </div>
        <nav>
          <button
            title="调试台"
            className="active"
            onClick={() => {
              locate(undefined)
              expand(false)
              toggleLeft(false)
            }}
          >
            <Activity />
            调试
          </button>
          <button title="电路" onClick={() => open('explore')}>
            <Cpu />
            电路
          </button>
          <button title="报告" onClick={() => open('report')}>
            <FileText />
            报告
          </button>
        </nav>
        <div className="extra">
          <button title="仪器设置" aria-label="仪器设置" onClick={() => open('device')}>
            <PlugZap size={17} />
            <span>仪器</span>
          </button>
          <em />
          <button className="assistant" aria-label="AI 助手" onClick={() => open('ai')} title="AI 助手">
            <MessageSquareText size={17} />
            <span>AI</span>
          </button>
          <AppearanceMenu />
          <button title="模型设置" aria-label="模型设置" onClick={() => open('settings')}>
            <Settings size={19} />
          </button>
          <button
            className="foldRight"
            aria-pressed={!hideGuide}
            aria-label="测量面板"
            title="测量面板"
            onClick={() => {
              expand(false)
              foldGuide(!hideGuide)
            }}
          >
            <PanelRight size={17} />
          </button>
        </div>
      </header>
      <div
        className={
          'layout' +
          (focus ? ' focus' : '') +
          (left ? ' menu' : '') +
          (hideList ? ' hideList' : '') +
          (hideGuide ? ' hideGuide' : '')
        }
      >
        {left && <button className="scrim" aria-label="关闭流程" onClick={() => toggleLeft(false)} />}
        <Sidebar
          p={p}
          open={(v) => {
            if (v === 'new') selectPin(undefined)
            open(v)
          }}
          go={go}
        />
        <div className="center">
          <Workspace
            board={board}
            step={s}
            onPick={pick}
            focus={focus}
            toggle={() => expand(!focus)}
            shell={shell}
            onShell={() => open('mechanical')}
            find={found}
          />
          {found && (
            <button className="return" onClick={() => locate(undefined)}>
              <X size={15} />
              返回测试
            </button>
          )}
        </div>
        <aside className="right">
          {found ? (
            <div className="guide empty">
              <Target size={28} />
              <h2>{pointName(found)}</h2>
              <p>{found.component ? '器件中心' : '测点定位'} · 记录已暂停</p>
              <button className="secondary" onClick={() => pick(found)}>
                查看详情
              </button>
              <button className="primary" onClick={() => locate(undefined)}>
                返回测试
              </button>
            </div>
          ) : s && m ? (
            <>
              <div className="guide">
                <div className="stepNum between">
                  <h1>{stepTitle(s)}</h1>
                  <button
                    title={board.demo ? '测试依据' : '编辑步骤'}
                    onClick={() => open(board.demo ? 'details' : 'edit')}
                  >
                    {board.demo ? <Info size={17} /> : <PenLine size={17} />}
                  </button>
                </div>
                {stepNote(s) && <p className="note">{stepNote(s)}</p>}
                <section className="readout">
                  <div className="between">
                    <span className="readingTitle">{demo ? '模拟读数' : live ? '仪表读数' : '手动读数'}</span>
                    {verdict && (
                      <span className={'result ' + (problem ? 'bad' : verdict === '待确认' ? 'neutral' : '')}>
                        {problem ? (
                          <TriangleAlert size={14} />
                        ) : verdict === '通过' ? (
                          <CircleCheck size={14} />
                        ) : (
                          <Info size={14} />
                        )}
                        {verdict}
                      </span>
                    )}
                  </div>
                  <div className="value">
                    {!demo && !live ? (
                      <input
                        type="number"
                        aria-label="手动读数"
                        value={manual}
                        placeholder="0.000"
                        onChange={(e) => type(e.target.value)}
                      />
                    ) : (
                      <strong className={display.length > 7 ? 'smaller' : ''}>{display}</strong>
                    )}{' '}
                    <span>{m.unit}</span>
                  </div>
                  {demo && <Sparkline points={signal} />}
                  {live && hardware !== undefined && (
                    <button className="link" onClick={() => open('read')}>
                      <RefreshCw size={14} />
                      重新读取
                    </button>
                  )}
                </section>
                <section className="spec">
                  <button title="仪器与模式" onClick={() => open('device')}>
                    <Gauge />
                    {m.label}
                    <b>
                      {live && allowed ? measurementName(s, device) : scope ? '示波器' : '万用表'} · {m.code}
                    </b>
                    <ChevronRight />
                  </button>
                  <button onClick={() => open('details')}>
                    <Target />
                    范围<b>{limits(s)}</b>
                    <ChevronRight />
                  </button>
                </section>
                <section className="probes">
                  <h3>接线</h3>
                  {[s.point, s.ground].map((pt, i) => (
                    <button key={i} onClick={() => (pt ? pick(pt) : open('edit'))}>
                      <i className={i ? 'neg' : 'pos'} />
                      {scope ? (i ? '参考端' : '信号端') : i ? '黑表笔' : '红表笔'}
                      <strong>{pt?.ref || '请选择'}</strong>
                      <small>
                        {pt?.net}
                        {pt && pt.side !== s.point.side ? ' · 异面' : ''}
                      </small>
                      <ChevronRight />
                    </button>
                  ))}
                </section>
                {!allowed && (
                  <button className="link" onClick={() => open('device')}>
                    模式不支持，切换仪器
                  </button>
                )}
                {!valid && (
                  <button className="link" onClick={() => open('edit')}>
                    请先指定参考地
                  </button>
                )}
                {(problem || (live && hardware === undefined && last?.verdict === '异常')) && (
                  <div className="alert">
                    {s.troubleshoot || '请核对测量设置、表笔接触和判定标准。'}
                    {s.next && (
                      <button onClick={() => go(steps.findIndex((t) => t.title === s.next))}>
                        回查{s.next} →
                      </button>
                    )}
                  </div>
                )}
              </div>
              <section className="actions">
                <button
                  className="primary"
                  disabled={!valid || !allowed || (!live && value === undefined)}
                  onClick={() => (live && hardware === undefined ? open('read') : record())}
                >
                  {live && hardware === undefined
                    ? '读取仪表'
                    : problem
                      ? '记录异常'
                      : current === steps.length - 1
                        ? '记录并完成'
                        : '记录并继续'}
                  <ArrowRight size={18} />
                </button>
                <div className="actionFoot">
                  <button disabled={!current} onClick={() => go(current - 1)}>
                    上一步
                  </button>
                  <button disabled={current === steps.length - 1} onClick={() => go(current + 1)}>
                    跳过
                    <ChevronRight size={14} />
                  </button>
                </div>
              </section>
            </>
          ) : (
            <div className="guide empty">
              <Cpu size={30} />
              <h2>暂无测试步骤</h2>
              <p>添加步骤或导入 PCB。</p>
              <button className="primary" onClick={() => open(board.components.length ? 'new' : 'projects')}>
                {board.components.length ? '添加测试' : '导入工程'}
              </button>
            </div>
          )}
        </aside>
      </div>
      <footer className="statusbar">
        <button className="mode" onClick={() => open('device')} title="仪器设置">
          <i className={demo ? 'sim' : live ? 'configured' : ''} />
          {demo ? '模拟' : live ? 'openEXP · ' + device.model : '手动录入'}
          <ChevronDown size={12} />
        </button>
        <em />
        <span className="statusBoard">{board.name}</span>
        {board.width > 0 && (
          <span className="sizeLabel">
            {+board.width.toFixed(2)} × {+board.height.toFixed(2)} mm
          </span>
        )}
        <span className={'saveState' + (saveState === '未保存' ? ' error' : '')}>
          {saveState === '已保存' && <Check size={13} />} {saveState}
        </span>
      </footer>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {panel && (
        <Dialog
          key={panel}
          wide={panel === 'report' || panel === 'explore'}
          title={titles[panel]}
          close={close}
          locked={busy}
        >
          {content[panel]?.()}
        </Dialog>
      )}
    </main>
  )
}
async function aligned(file?: File, a: Alignment = centered) {
  if (!file) return
  const model = await loadMechanical(file)
  model.position.set(a.x, a.y, a.z)
  model.rotation.z = (a.angle * Math.PI) / 180
  return model
}
export async function boot(stage: (message: string) => void) {
  stage('正在恢复本地工程…')
  let p = project(demoSession(), 'demo'),
    shell: Group | undefined,
    warning = ''
  try {
    p = (await recent())[0] || p
  } catch {
    warning = '本机存储不可用，记录临时保留。'
  }
  try {
    if (p.file) stage('正在载入结构模型…')
    shell = await aligned(p.file, p.offset)
  } catch {
    warning = '结构模型载入失败，请重新选择。'
  }
  stage('正在绘制电路板…')
  await new Promise<void>((ready, reject) => {
    const root = createRoot(document.getElementById('root')!, {
      onUncaughtError(error) {
        console.error(error)
        reject(error)
      },
    })
    root.render(<Workbench initial={p} initialShell={shell} warning={warning} onReady={ready} />)
  })
}
