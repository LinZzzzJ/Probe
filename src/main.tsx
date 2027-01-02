import { memo, useCallback, useState, useEffect, useMemo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Cpu,
  FileText,
  FolderOpen,
  Gauge,
  Info,
  PanelLeft,
  PlugZap,
  Plus,
  RotateCcw,
  Settings,
  MessageSquareText,
  PanelRight,
  X,
  Target,
  PenLine,
  Search,
  Home,
} from 'lucide-react'
import type { Group } from 'three'
import {
  demoSession,
  api,
  csv,
  judge,
  measures,
  limits,
  makeEntry,
  units,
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
import { deviation, nextCheck, previousFault, measurementContext } from './diagnostics'
import { Instrument } from './MeterPanel'
import { scaledLimits } from './instrument'
import { QuickFind } from './QuickFind'
import { latestByStep, afterReading } from './workflow'
import { AppearanceMenu } from './AppearanceMenu'
import { launch } from './launch'
import { Spatial } from './Spatial'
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
import { save, project, recent, centered, download, type Project, type Alignment } from './storage'
import { workbook } from './workbook'
import { loadMechanical } from './mechanical'
import { dispose } from './renderer'
import './style.css'
import { Hub, Preferences, useSizing, readPreference, pref, type StudioProps } from './Studio'

import { Sheet, Photo } from './Sheet'
import { Library } from './Library'
import { Topology } from './Topology'
import { Research } from './Research'
import { remember } from './profiles'
import { routed } from './reasoning'
import { Wave } from './Wave'
import { Quality } from './Quality'
import { Sequence } from './Sequence'
import { advance } from './sequence'
import { ListChecks } from 'lucide-react'
import { Usage, UsageButton } from './Usage'
import { Sparkles } from 'lucide-react'
import { Atlas } from './Atlas'
import type { Topic } from './reasoning'
import { Specs } from './Specs'
import { useFollowing } from './useFollowing'
import { Coach, TaskStrip } from './Coach'
import { decide, pause, roundHistory } from './mission'
import { FaultTree } from './FaultTree'
import { Memory } from './Memory'
import { assigned } from './profiles'
import { Roster } from './Roster'
import { Bench } from './Bench'
import { selectProject } from './usage'
import { Pilot } from './Pilot'
import './space.css'
type Panel =
  | 'home'
  | 'bench'
  | 'pilot'
  | 'roster'
  | 'memory'
  | 'faultTree'
  | 'coach'
  | 'specs'
  | 'atlas'
  | 'usage'
  | 'sequence'
  | 'quality'
  | 'wave'
  | 'research'
  | 'topology'
  | 'library'
  | 'sheet'
  | 'photo'
  | 'preferences'
  | 'search'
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
  search: '快速查找',
  home: '工程首页',
  pilot: 'AI 调试向导',
  bench: '仪器管理中心',
  roster: '模型分工',
  memory: '工程记忆',
  faultTree: '故障树',
  coach: 'AI 工程师',
  specs: '手册参数',
  atlas: '电路图谱',
  usage: 'AI 用量',
  sequence: '测试序列',
  quality: '良品对比与故障库',
  wave: '波形工作台',
  research: '工程分析',
  topology: '系统拓扑',
  library: '器件与资料',
  sheet: '原理图',
  photo: '实物对齐',
  preferences: '设置',
  projects: '工程管理',
  device: '仪器设置',
  settings: '模型设置',
  ai: '测量分析',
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
const englishTitles: Record<Panel, string> = {
  pilot: 'Guided debugging',
  bench: 'Instrument center',
  roster: 'Model routing',
  memory: 'Engineering memory',
  faultTree: 'Fault tree',
  coach: 'AI engineer',
  specs: 'Datasheet',
  atlas: 'Circuit graph',
  usage: 'AI usage',
  search: 'Search',
  home: 'Workspace',
  sequence: 'Sequence',
  quality: 'Reference & Repairs',
  wave: 'Waveform',
  research: 'Engineering Analysis',
  topology: 'Topology',
  library: 'Components & Documents',
  sheet: 'Schematic',
  photo: 'Board Photo',
  preferences: 'Settings',
  projects: 'Projects',
  device: 'Instruments',
  settings: 'AI Models',
  ai: 'Measurement Review',
  explore: 'Circuit',
  report: 'Report',
  mechanical: 'Mechanical',
  new: 'New Step',
  edit: 'Edit Step',
  details: 'Test Criteria',
  read: 'Confirm Connections',
  point: 'Test Point',
  reset: 'New Run',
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
const Sidebar = memo(function Sidebar({
  p,
  open,
  go,
  grip,
}: {
  p: Project
  grip: ReactNode
  open: (x: Panel) => void
  go: (i: number) => void
}) {
  const inRound =
    !!p.mission &&
    p.mission.mode === p.mode &&
    (p.mission.end === undefined || p.mission.end === p.history.length)
  const latest = useMemo(() => latestByStep(roundHistory(p)), [p.history, p.mode, p.mission])
  const n = p.steps.length,
    completed = p.steps.filter((s) =>
      inRound ? latest.get(s.id)?.verdict === '通过' : latest.get(s.id)
    ).length
  const [hide, toggle] = useState<string[]>([])
  useEffect(() => {
    toggle((h) => h.filter((g) => g !== p.steps[p.current]?.group))
    document.querySelector('.item.selected')?.scrollIntoView({ block: 'nearest' })
  }, [p.current, p.id])
  return (
    <aside className="left">
      {grip}
      <div className="progress">
        <div className="between">
          <h2>
            {inRound ? '本轮通过' : '测试流程'}{' '}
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
              aria-expanded={!hide.includes(g)}
              onClick={() => toggle((h) => (h.includes(g) ? h.filter((s) => s !== g) : [...h, g]))}
            >
              {hide.includes(g) ? <ChevronRight /> : <ChevronDown />}
              {groupTitle(g)}
            </button>
            {!hide.includes(g) &&
              p.steps.map((s, i) => {
                if (s.group !== g) return null
                const done = latest.get(s.id),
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
                    aria-label={stepTitle(s) + (done ? ' · ' + done.verdict : '')}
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
                    {selected && <Activity size={15} aria-hidden="true" />}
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
})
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
    [guidedEdit, returnToPilot] = useState(false),
    [panel, setPanel] = useState<Panel | undefined>(() =>
      readPreference('start') === 'home' ? 'home' : undefined
    ),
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
    [nativeAi, setNativeAi] = useState({ busy: false, answer: '', error: '' }),
    [nativeBench, setNativeBench] = useState({
      busy: false,
      available: false,
      message: '',
      models: [] as DeviceStatus['models'],
    }),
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
    [instrumentId, identify] = useState<string>(),
    [hardware, reading] = useState<number>(),
    [signalTask, waveReview] = useState(false),
    [backToStudy, fromStudy] = useState(false),
    [planTask, planReview] = useState(false),
    [topic, subject] = useState<Topic>(),
    [suggested, previewOrder] = useState<string[]>(),
    [stations, rememberStation] = useState<DeviceConfig[]>([]),
    [guided, guide] = useState(readPreference('guided') === '1'),
    [en, language] = useState(readPreference('language') === 'en'),
    [recorded, markRecorded] = useState(false),
    [tick, time] = useState(0)
  useEffect(() => selectProject(p.id), [p.id])
  const coachModel = assigned('coach', config)
  const follow = useFollowing(p, coachModel, store)
  const [draft, setDraft] = useState<{ id: string; goal: string }>()
  const sizing = useSizing()
  const leftGrip = useMemo(() => sizing.grip(true), [])
  const { steps, current, board, history } = p
  const s = steps[current] as Step | undefined
  useEffect(() => {
    document.querySelector('.right .guide')?.scrollTo(0, 0)
    document.querySelector('.layout')?.scrollTo(0, 0)
  }, [s, found, board])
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
  const recentRound = useMemo(() => roundHistory(p), [history, p.mode, p.mission])
  const results = useMemo(() => latestByStep(recentRound), [recentRound])
  const last = s ? results.get(s.id) : undefined
  const complete = useMemo(
    () => steps.every((t, i) => i === current || results.has(t.id)),
    [steps, current, results]
  )
  useEffect(() => {
    if (!demo || panel || found || s?.sample === undefined) return
    let timer: number | undefined
    function refresh() {
      clearInterval(timer)
      if (!document.hidden) timer = window.setInterval(() => time((n) => n + 1), 750)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [demo, panel, found, s])
  useEffect(() => {
    let active = true
    saved('保存中')
    save(p).then(
      (backedUp) => {
        if (active && !backedUp) notify('工程已保存，空间不足，未保留自动副本。')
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
    if (!busy && saveState === '已保存') return
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [busy, saveState])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => notify(''), 4200)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        panel ||
        e.isComposing ||
        e.defaultPrevented ||
        document.getElementById('root')?.inert ||
        document.querySelector('#themePicker:popover-open')
      )
        return
      if (e.key === 'Escape') {
        if (found) locate(undefined)
        else if (left) toggleLeft(false)
        else expand(false)
        return
      }
      if (e.altKey || e.shiftKey) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!e.repeat) open('search')
        return
      }
      if (
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest('input,select,textarea')))
      )
        return
      if (e.key.toLowerCase() === 'f' && board.width > 0 && board.height > 0) {
        e.preventDefault()
        toggleLeft(false)
        expand((v) => !v)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel, board, found, left])
  function clear() {
    markRecorded(false)
    reading(undefined)
    type('')
    fail('')
  }
  function close() {
    if (!busy) {
      setPanel(guidedEdit ? 'pilot' : undefined)
      returnToPilot(false)
      fail('')
    }
  }
  const open = useCallback((x: Panel) => {
    fromStudy(false)
    waveReview(false)
    planReview(false)
    subject(undefined)
    previewOrder(undefined)
    fail('')
    setPanel(x)
    toggleLeft(false)
  }, [])
  const fromSidebar = useCallback(
    (x: Panel) => {
      if (x === 'new') selectPin(undefined)
      open(x)
    },
    [open]
  )
  const go = useCallback(
    (i: number) => {
      if (i < 0 || i >= steps.length) return
      foldGuide(false)
      notify('')
      if (i !== current) {
        clear()
        store({ ...p, mission: pause(p.mission), pending: undefined, current: i })
      }
      locate(undefined)
      toggleLeft(false)
      close()
    },
    [p, busy]
  )
  const pick = useCallback(
    (pt: Point) => {
      selectPin(pt)
      open('point')
    },
    [open]
  )
  const onShell = useCallback(() => open('mechanical'), [open])
  const toggleFocus = useCallback(() => {
    toggleLeft(false)
    expand((v) => !v)
  }, [])
  function inspect(pt: Point) {
    // Locating another part pauses recording. The current step retains its pending value.
    locate(pt)
    close()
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
    store({ ...next, mode, mission: pause(next.mission), pending: undefined })
    setPanel(next.board.demo ? undefined : 'explore')
  }
  function applyDevice(d: DeviceConfig) {
    follow.stop()
    if (d.mode === 'openexp')
      rememberStation((list) =>
        [
          d,
          ...list.filter((x) => x.resource !== d.resource || x.channel !== d.channel || x.model !== d.model),
        ].slice(0, 8)
      )
    setDevice(d)
    clear()
    const i = d.mode === 'demo' && d.fault ? steps.findIndex((t) => t.point.net === '3V3') : -1
    store({
      ...p,
      mission: d.mode === device.mode && i < 0 ? p.mission : pause(p.mission),
      pending: d.mode === device.mode && i < 0 ? p.pending : undefined,
      mode: d.mode,
      current: i >= 0 ? i : current,
    })
    locate(undefined)
    close()
  }
  function record(review?: number) {
    if (follow.current?.waiting || !s || value === undefined || found || !valid || !allowed) return
    const entry = makeEntry(s, value, device.mode, measurementName(s, device))
    if (live) entry.instrumentId = instrumentId
    if (p.conditions)
      entry.setup = JSON.stringify([p.conditions.revision, p.conditions.serial, p.conditions.setup])
    const entries = [...history, entry]
    const { index, report, returning } = afterReading(
      routing,
      current,
      history,
      { ...entry, step: routing[current] },
      review
    )
    if (p.mission?.active && p.mission.mode === device.mode) {
      const next = { ...p, history: entries }
      const d = decide(next, p.mission)
      const progress = {
        ...next,
        current: d.index,
        mission: { ...p.mission, active: d.state === 'ready', reason: d.reason, proof: undefined },
      }
      store(progress)
      void follow.recorded(progress)
      clear()
      locate(undefined)
      expand(false)
      foldGuide(false)
      if (d.state !== 'ready') open('coach')
      else notify(d.reason)
      return
    }
    const run = advance(p.pending, entry, steps)
    if (run && entry.verdict !== '异常') {
      store({ ...p, pending: run.next, current: run.index, history: entries })
      clear()
      locate(undefined)
      if (run.state === 'done') open('report')
      else notify(run.state === 'pause' ? '判据待确认 · 序列已暂停' : '已记录 · 请核对下一个测点')
      return
    }
    store({ ...p, pending: undefined, current: index, history: entries })
    locate(undefined)
    if (entry.verdict === '异常') {
      if (index === current) {
        markRecorded(true)
        if (live) reading(undefined)
      } else clear()
      close()
      notify('已记录异常 · ' + s.point.ref)
      expand(false)
      foldGuide(false)
      return
    }
    clear()
    if (report) open('report')
    else
      notify(
        returning
          ? '已记录 · 请复测 ' + steps[index].point.ref
          : '已记录 ' + s.point.ref + ' · ' + pretty(value) + ' ' + units(s)
      )
  }
  async function measure() {
    if (!s || busy || found || !valid || !compatible(s, device)) return
    wait(true)
    fail('')
    markRecorded(false)
    reading(undefined)
    try {
      const r = await api<{
        value: number
        quantity: string
        unit: string
        model: string
        channel?: number
        identity?: string
      }>('measure', {
        model: device.model,
        resource: device.resource,
        quantity: s.quantity,
        confirmed: true,
        ...(device.kind === 'scope' ? { channel: device.channel } : {}),
      })
      if (
        !Number.isFinite(r.value) ||
        r.unit !== units(s) ||
        r.quantity !== s.quantity ||
        r.model !== device.model ||
        (device.kind === 'scope' && r.channel !== device.channel)
      )
        throw Error('返回数据与当前仪表或模式不匹配。')
      identify(typeof r.identity === 'string' ? r.identity.split(',').slice(0, 3).join(',') : undefined)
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
  const pins = useMemo(() => allPoints(board), [board])
  const valid = useMemo(
    () =>
      !!s?.ground &&
      s.ground.net !== s.point.net &&
      pins.some((a) => samePoint(s.point, a)) &&
      pins.some((a) => samePoint(s.ground!, a)),
    [s, pins]
  )
  const previous = previousFault(s, last, device)
  const routing = useMemo(() => routed(p), [p.steps, p.links])
  const check = s && nextCheck(routing[current], routing)
  const problem = verdict === '异常'
  const saveBeforeCheck = problem && !recorded && valid && allowed
  function reviewFault(index: number) {
    if (saveBeforeCheck) record(index)
    else go(index)
  }
  function investigate(t: Topic) {
    open('research')
    subject(t)
  }
  const studio: StudioProps = { p, open, close, load: useProject, update: store }
  const content: Partial<Record<Panel, () => ReactNode>> = {
    sheet: () => <Sheet board={board} pt={found ?? s?.point} locate={inspect} />,
    photo: () => (
      <Photo
        p={p}
        update={store}
        pt={found ?? s?.point}
        config={assigned('vision', config)}
        locked={wait}
        settings={() => open('settings')}
      />
    ),
    library: () => <Library p={p} update={store} locate={inspect} locked={wait} />,
    topology: () => <Topology p={p} update={store} locate={inspect} />,
    research: () => (
      <Research
        topic={topic}
        signalTask={signalTask}
        planTask={planTask}
        preview={(ids) => {
          open('sequence')
          previewOrder(ids)
        }}
        quick={() => open('ai')}
        p={p}
        config={assigned('research', config)}
        mode={device.mode}
        value={found ? undefined : value}
        go={go}
        update={store}
        settings={() => {
          fromStudy(true)
          setPanel('settings')
        }}
        locked={wait}
      />
    ),
    wave: () => <Wave p={p} update={store} locked={wait} research={investigate} />,
    quality: () => (
      <Quality
        p={p}
        update={store}
        go={go}
        start={(next) => {
          clear()
          locate(undefined)
          store({ ...next, mission: undefined, pending: undefined })
          foldGuide(false)
          expand(false)
          close()
        }}
      />
    ),
    sequence: () => (
      <Sequence
        suggested={suggested}
        p={p}
        device={device}
        update={store}
        go={go}
        plan={() => {
          open('research')
          planReview(true)
        }}
        start={(queue) => {
          clear()
          locate(undefined)
          foldGuide(false)
          expand(false)
          store({
            ...p,
            mission: pause(p.mission),
            sequence: queue,
            pending: queue,
            current: steps.findIndex((t) => t.id === queue[0]),
          })
          close()
        }}
        seed={(rows) => {
          clear()
          locate(undefined)
          expand(false)
          foldGuide(false)
          const mode = rows[0].mode
          setDevice({ ...device, mode, fault: false })
          store({
            ...p,
            id: crypto.randomUUID(),
            board: { ...board, name: board.name + ' · 批量' },
            mode,
            current: 0,
            history: rows,
            mission: undefined,
            pending: undefined,
            conditions: undefined,
            reference: undefined,
            investigations: [],
            trace: undefined,
            cases: [],
            repairs: [],
          })
          open('report')
        }}
      />
    ),
    usage: () => <Usage project={p.id} roster={() => open('roster')} settings={() => open('settings')} />,
    atlas: () => (
      <Atlas
        p={p}
        mode={device.mode}
        locate={inspect}
        go={go}
        review={investigate}
        topology={() => open('topology')}
      />
    ),
    specs: () => (
      <Specs
        p={p}
        config={assigned('spec', config)}
        locked={wait}
        library={() => open('library')}
        settings={() => open('settings')}
        apply={(next) => {
          clear()
          locate(undefined)
          store(next)
          close()
          notify('已修订判据，请重新测量')
        }}
      />
    ),
    coach: () => (
      <Coach
        p={p}
        mode={device.mode}
        review={investigate}
        config={coachModel}
        follow={follow.current}
        stop={follow.stop}
        draft={draft?.id === p.id ? draft.goal : undefined}
        saveDraft={(goal) => setDraft({ id: p.id, goal })}
        open={open}
        locked={wait}
        update={store}
        start={(mission, current, enabled, answer) => {
          follow.begin(mission, enabled, answer)
          setDraft(undefined)
          store({ ...p, mode: device.mode, mission, pending: undefined, current })
          guide(true)
          foldGuide(false)
          locate(undefined)
          expand(false)
          clear()
          close()
        }}
      />
    ),
    faultTree: () => (
      <FaultTree p={p} mode={device.mode} go={go} review={investigate} link={() => open('topology')} />
    ),
    memory: () => <Memory p={p} review={investigate} quality={() => open('quality')} />,
    roster: () => <Roster config={config} settings={() => open('settings')} />,
    pilot: () => (
      <Pilot
        p={p}
        config={assigned('pilot', config, assigned('bench', config))}
        critic={assigned('critique', config, assigned('pilot', config, assigned('bench', config)))}
        lock={wait}
        link={open}
        amend={(i) => {
          clear()
          selectPin(undefined)
          locate(undefined)
          returnToPilot(true)
          if (i === undefined || i < 0) open('new')
          else {
            store((prev) => ({ ...prev, current: i, pending: undefined, mission: pause(prev.mission) }))
            open('edit')
          }
        }}
        save={(entries, goal, proof, start, analyses) => {
          const history = [...p.history, ...entries]
          store({
            ...p,
            history,
            pending: undefined,
            investigations: [
              ...analyses,
              ...(p.investigations || []).filter((x) => !analyses.some((a) => a.when === x.when)),
            ].slice(0, 30),
            mission: {
              guided: true,
              start,
              end: history.length,
              goal,
              mode: history.at(-1)!.mode,
              active: false,
              order: p.steps.map((s) => s.id),
              proof: proof || undefined,
            },
          })
          notify('已保存本轮读数')
        }}
      />
    ),
    bench: () => (
      <Bench
        mentor={{
          config: assigned('bench', config),
          project: p.id,
          valid: valid && !found,
          record:
            !valid || !s || found || p.pending || p.mission?.active || board.demo
              ? undefined
              : (at, value, name) => {
                  const entry = makeEntry(s, value, 'openexp', name)
                  entry.when = new Date(at).toISOString()
                  if (
                    history.some((r) => r.mode === 'openexp' && r.when === entry.when && r.device === name)
                  ) {
                    notify('这条读数已记录')
                    return
                  }
                  if (p.conditions)
                    entry.setup = JSON.stringify([
                      p.conditions.revision,
                      p.conditions.serial,
                      p.conditions.setup,
                    ])
                  store({ ...p, history: [...history, entry] })
                  notify('已记录 ' + pointName(s.point) + ' · ' + entry.verdict)
                },
          step: s,
          settings: () => open('settings'),
          usage: () => open('usage'),
        }}
        locked={wait}
        settings={() => open('device')}
        wave={() => open('wave')}
      />
    ),
    home: () => <Hub {...studio} locked={wait} />,
    preferences: () => (
      <Preferences
        en={en}
        setLanguage={(v) => {
          language(v)
          pref('language', v ? 'en' : 'zh')
        }}
        open={open}
        reset={() => {
          sizing.reset()
          foldList(false)
          foldGuide(false)
          close()
          notify('已恢复默认布局')
        }}
      />
    ),
    search: () => (
      <QuickFind
        board={board}
        steps={steps}
        pins={pins}
        choose={(target) => {
          if (target.kind === 'command') open(target.panel)
          else if (target.kind === 'step') go(target.index)
          else inspect(target.point)
        }}
      />
    ),
    projects: () => (
      <ImportDialog
        open={useProject}
        id={p.id}
        locked={wait}
        reset={() => useProject(project(demoSession(), 'demo'))}
      />
    ),
    explore: () => (
      <>
        <div className="pills">
          <button onClick={() => open('atlas')}>电路图谱</button>
          <button onClick={() => open('topology')}>系统拓扑</button>
          <button onClick={() => open('faultTree')}>故障树</button>
          <button onClick={() => open('sheet')}>原理图</button>
          <button onClick={() => open('photo')}>实物对齐</button>
          <button onClick={() => open('library')}>器件与资料</button>
          <button onClick={() => open('specs')}>手册参数</button>
        </div>
        <Explore board={board} locate={inspect} />
      </>
    ),
    device: () => (
      <>
        <button className="link" onClick={() => open('bench')}>
          仪器管理中心 →
        </button>
        <button className="link" onClick={() => open('wave')}>
          波形工作台 · MSO / CSV →
        </button>
        {!!stations.length && (
          <>
            <h3>本次使用过的仪器</h3>
            <div className="pills">
              {stations.map((v, i) => (
                <button key={i} title={v.resource} onClick={() => applyDevice(v)}>
                  {v.model}
                  {v.kind === 'scope' ? ' · CH' + v.channel : ''} · {v.resource}
                </button>
              ))}
            </div>
          </>
        )}
        <DeviceDialog device={device} apply={applyDevice} showDemo={!!board.demo} />
      </>
    ),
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
    report: () => (
      <>
        <div className="flowBar reportLinks">
          <button className="link" onClick={() => open('quality')}>
            良品对比与故障库 →
          </button>
          <button className="link" onClick={() => open('memory')}>
            工程记忆 →
          </button>
        </div>
        <Report session={p} go={go} />
      </>
    ),
    ai: () => (
      <>
        {p.mission && (
          <div className="statPanel">
            <b>{p.mission.goal}</b>
            <p>{p.mission.proof ? '功能已确认 · ' + p.mission.proof : '尚未确认功能'}</p>
          </div>
        )}
        <button className="link" onClick={() => open('research')}>
          工程分析与测试规划 →
        </button>
        <AiDialog
          config={config}
          ask
          apply={applyConfig}
          step={found ? undefined : s}
          reading={found ? undefined : (value ?? previous)}
          previous={value === undefined && previous !== undefined}
          check={check}
          saveBeforeCheck={saveBeforeCheck}
          go={reviewFault}
          device={device}
        />
      </>
    ),
    settings: () => (
      <>
        <button className="link" onClick={() => open('roster')}>
          模型分工 →
        </button>
        <AiDialog config={config} ask={false} apply={applyConfig} step={s} device={device} />
      </>
    ),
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
                  转到 {stepTitle(t)}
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
            <button className="secondary" onClick={() => inspect(pin)}>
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
              mission: undefined,
              pending: undefined,
              trace: undefined,
              investigations: [],
              cases: [],
              repairs: [],
              conditions: undefined,
              reference: undefined,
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
  async function askNativeAi(question: string, test = false) {
    const a = assigned('pilot', config)
    setNativeAi({ busy: true, answer: '', error: '' })
    try {
      const reply = await api<{ answer: string }>('ai', {
        ...a,
        action: test ? 'test' : 'ask',
        question: test ? undefined : question,
        context: test ? undefined : measurementContext(s, value, device),
      })
      setNativeAi({ busy: false, answer: reply.answer, error: '' })
    } catch (e) {
      setNativeAi({ busy: false, answer: '', error: (e as Error).message })
    }
  }
  async function refreshNativeBench() {
    setNativeBench((v) => ({ ...v, busy: true, message: '' }))
    try {
      const status = await api<DeviceStatus>('status')
      setNativeBench({
        busy: false,
        available: status.available,
        message: status.message,
        models: status.models,
      })
    } catch (e) {
      setNativeBench({ busy: false, available: false, message: (e as Error).message, models: [] })
    }
  }
  function exportNativeReport(kind: 'csv' | 'excel' | 'print', scope: 'round' | 'all') {
    const active = scope === 'round' && p.mission ? p.mission : undefined
    const rows = active
      ? p.history.slice(active.start, active.end).filter((r) => r.mode === active.mode)
      : p.history
    if (kind === 'print') {
      open('report')
      window.setTimeout(() => window.print(), 220)
      return
    }
    if (kind === 'csv') {
      const content=csv({ ...p, history: rows }, active)
      const test=window as Window & {probeSpatialTest?:boolean;probeSpatialExports?:{csv?:boolean;excel?:boolean}}
      if(test.probeSpatialTest) {
        test.probeSpatialExports={...test.probeSpatialExports,csv:content.startsWith('\ufeff')&&content.includes(board.name)}
        return
      }
      download(content,board.name + (active ? '-引导报告.csv' : '-调试报告.csv'))
      return
    }
    const bytes=new Uint8Array(workbook(p, rows, active))
    const test=window as Window & {probeSpatialTest?:boolean;probeSpatialExports?:{csv?:boolean;excel?:boolean}}
    if(test.probeSpatialTest) {
      test.probeSpatialExports={...test.probeSpatialExports,excel:bytes.length>1000&&bytes[0]===0x50&&bytes[1]===0x4b}
      return
    }
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
    )
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = board.name + '-调试报告.xlsx'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 20000)
  }
  function applyNativeAiConfig(next: Partial<ApiConfig>) {
    applyConfig({ ...config, ...next, apiKey: next.apiKey?.trim() || config.apiKey })
    setNativeAi({ busy: false, answer: '', error: '' })
  }
  function applyConfig(a: ApiConfig) {
    follow.stop()
    remember(a)
    configure(a)
    const { provider, model, baseUrl } = a
    if (!/[?#@]/.test(baseUrl))
      try {
        localStorage.setItem('probe-api', JSON.stringify({ provider, model, baseUrl }))
      } catch {}
    if (panel === 'settings' && backToStudy && model && baseUrl) {
      fromStudy(false)
      setPanel('research')
      return
    }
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
          copy[index] =
            step && (history.some((r) => r.step.id === step.id) || p.investigations?.length || p.reference)
              ? { ...t, id: crypto.randomUUID() }
              : t
          store({
            ...p,
            steps: copy,
            mission:
              guidedEdit && p.mission?.guided && !history.some((r) => r.step.id === step?.id)
                ? { ...p.mission, order: copy.map((t) => t.id), active: false }
                : pause(p.mission),
            current: index,
            sequence: p.sequence?.map((id) => (id === step?.id ? copy[index].id : id)),
            pending: undefined,
          })
          clear()
          selectPin(undefined)
          locate(undefined)
          close()
        }}
      />
    )
  }
  const meter = s && m && (
    <Instrument
      step={s}
      device={device}
      history={recentRound}
      signal={signal}
      scope={!!scope}
      value={value}
      manual={manual}
      type={(v) => {
        type(v)
        markRecorded(false)
      }}
      compact={focus}
      read={() => open('read')}
      details={() => open('details')}
    />
  )
  const primary = (
    <button
      className="primary"
      disabled={!!follow.current?.waiting || !valid || !allowed || (!live && value === undefined)}
      onClick={() => (live && hardware === undefined ? open('read') : record())}
    >
      {follow.current?.waiting
        ? '正在分析读数…'
        : live && hardware === undefined
          ? en
            ? 'Read'
            : '读取仪表'
          : problem
            ? en
              ? 'Record failure'
              : '记录异常'
            : p.mission?.active
              ? en
                ? 'Record & review'
                : '记录并判断'
              : (p.pending?.length ? p.pending.length === 1 : complete)
                ? en
                  ? 'Record & finish'
                  : '记录并完成'
                : en
                  ? 'Record & next'
                  : '记录并继续'}
      <ArrowRight size={17} />
    </button>
  )
  return (
    <main className={focus ? 'concentrate' : guided ? 'guided' : ''}>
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
            <img src="/probe.svg?v=2.0.0-rc.1" alt="" />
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
          <button className="project" onClick={() => open('home')} title="工程首页">
            <Home size={15} />
            <span>{board.name}</span>
            {board.demo && <small>Rev A</small>}
            <ChevronDown size={14} />
          </button>
        </div>
        <nav aria-label="工作台">
          <button
            title="调试台"
            className="active"
            aria-current="page"
            onClick={() => {
              locate(undefined)
              expand(false)
              toggleLeft(false)
            }}
          >
            <Activity />
            {en ? 'Debug' : '调试'}
          </button>
          <button title="电路" onClick={() => open('explore')}>
            <Cpu />
            {en ? 'Circuit' : '电路'}
          </button>
          <button title="测试序列" aria-label="测试序列" onClick={() => open('sequence')}>
            <ListChecks />
            {en ? 'Sequence' : '序列'}
          </button>
          <button title="报告" onClick={() => open('report')}>
            <FileText />
            {en ? 'Report' : '报告'}
          </button>
        </nav>
        <div className="extra">
          <button
            className="quickButton"
            title="快速查找 · Ctrl + K"
            aria-label="快速查找"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={() => open('search')}
          >
            <Search size={17} />
            <kbd>Ctrl K</kbd>
          </button>
          <button title="仪器管理中心" aria-label="仪器管理中心" onClick={() => open('bench')}>
            <PlugZap size={17} />
            <span>{en ? 'Devices' : '仪器'}</span>
          </button>
          <em />
          <button
            className="assistant"
            aria-label="打开 AI 调试向导"
            onClick={() => open('pilot')}
            title="AI 调试向导"
          >
            <MessageSquareText size={17} />
            <span>{en ? 'AI guide' : 'AI 引导'}</span>
          </button>
          <Spatial
            board={board}
            steps={steps}
            current={current}
            mode={device.mode}
            value={value}
            open={open}
            record={record}
            inspect={inspect}
            saveSequence={(ids) => store({ ...p, sequence: ids })}
            deviceConfig={device}
            applyDevice={applyDevice}
            aiConfig={assigned('pilot', config)}
            nativeAi={nativeAi}
            askAi={askNativeAi}
            applyAiConfig={applyNativeAiConfig}
            exportReport={exportNativeReport}
            nativeBench={nativeBench}
            refreshBench={refreshNativeBench}
            sequence={p.sequence}
            history={recentRound}
            allHistory={p.history}
            blocked={!!panel || busy || !!found}
            go={go}
            notify={notify}
          />
          <AppearanceMenu />
          <button title="设置" aria-label="设置" onClick={() => open('preferences')}>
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
        style={sizing.style}
        className={
          'layout' +
          (focus ? ' focus' : '') +
          (left ? ' menu' : '') +
          (hideList ? ' hideList' : '') +
          (hideGuide ? ' hideGuide' : '')
        }
      >
        {left && <button className="scrim" aria-label="关闭流程" onClick={() => toggleLeft(false)} />}
        <Sidebar grip={leftGrip} p={p} open={fromSidebar} go={go} />
        <div className="center">
          <Workspace
            board={board}
            step={s}
            onPick={pick}
            focus={focus}
            toggle={toggleFocus}
            shell={shell}
            onShell={onShell}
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
          {sizing.grip(false)}
          {found ? (
            <div className="guide empty">
              <Target size={28} />
              <div className="targetInfo">
                <small>
                  {found.component ? '器件中心' : '焊盘'} · {found.side === 'top' ? '正面' : '背面'}
                </small>
                <h2>{pointName(found)}</h2>
                <p>
                  X {found.x.toFixed(2)}　Y {found.y.toFixed(2)} mm
                </p>
                <small>记录已暂停</small>
              </div>
              <button className="secondary" onClick={() => pick(found)}>
                查看详情
              </button>
              <button className="primary" onClick={() => locate(undefined)}>
                返回测试
              </button>
            </div>
          ) : s && m ? (
            <>
              <div className="guide" key={s.id}>
                <div className="engineerLine">
                  <button onClick={() => open('coach')}>
                    <Sparkles size={14} />
                    AI 工程师
                  </button>
                  <button title="AI 使用情况" onClick={() => open('usage')}>
                    用量 <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
                <TaskStrip p={p} follow={follow.current} stop={follow.stop} show={() => open('coach')} />
                <div className="stepNum between">
                  <h1>{stepTitle(s)}</h1>
                  <button
                    title={board.demo ? '测试依据' : '编辑步骤'}
                    onClick={() => open(board.demo ? 'details' : 'edit')}
                  >
                    {board.demo ? <Info size={17} /> : <PenLine size={17} />}
                  </button>
                </div>
                {!!p.pending?.length && (
                  <div className="between">
                    <small>序列 · 剩余 {p.pending.length} 项</small>
                    <button className="link" onClick={() => store({ ...p, pending: undefined })}>
                      停止序列
                    </button>
                  </div>
                )}
                {stepNote(s) && <p className="note">{stepNote(s)}</p>}
                {guided && !focus && (
                  <ol className="guideSteps">
                    <li>
                      {pointName(s.point)} ↔ {pointName(s.ground)}
                    </li>
                    <li>
                      {scope ? '示波器' : '万用表'} · {m.label}
                    </li>
                    <li>{s.range ? limits(s) : '请先填写判据'}</li>
                  </ol>
                )}
                {!s.range && (
                  <button className="link" onClick={() => open('specs')}>
                    从手册核对判据 →
                  </button>
                )}
                {!focus && meter}
                {(problem || (value === undefined && previous !== undefined)) && (
                  <div className="alert diagnosis">
                    <strong>
                      {value === undefined ? '上次记录 · ' : ''}
                      {deviation(s, value ?? previous)}
                    </strong>
                    {s.sample !== undefined && s.point.net === '3V3'
                      ? '检查 U2 输入，再核对使能和负载。'
                      : s.troubleshoot || '核对接线、模式和判据。'}
                    <div className="checkActions">
                      <button onClick={() => open('faultTree')}>故障树 →</button>
                      {check && (
                        <button title={check.title} onClick={() => reviewFault(check.index)}>
                          {saveBeforeCheck ? '记录并回查' : '回查'} {check.point.ref}
                          <ChevronRight size={13} />
                        </button>
                      )}
                      <button onClick={() => open('ai')}>
                        分析
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                )}
                <section className="spec">
                  <button title="仪器与模式" onClick={() => open('device')}>
                    <Gauge />
                    {m.label}
                    <b>
                      {live && allowed ? measurementName(s, device) : scope ? '示波器' : '万用表'} · {m.code}
                    </b>
                    <ChevronRight />
                  </button>
                </section>
                <section className="probes">
                  <h3>{en ? 'Connections' : '接线'}</h3>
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
              </div>
              <section className="actions">
                {primary}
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
      {focus && s && !found && (
        <footer className="focusDock">
          <div className="focusStep">
            <button onClick={() => open('details')}>
              {stepTitle(s)}
              <Info size={15} />
            </button>
            <span>
              {s.point.ref} → {s.ground?.ref ?? '未设参考端'} ·{' '}
              {scaledLimits(s, device.mode === 'manual', value)}
            </span>
            {(!demo || s.quantity === 'resistance') && <small>{stepNote(s)}</small>}
          </div>
          {meter}
          <div className="focusCommands">
            <button aria-label="上一步" title="上一步" disabled={!current} onClick={() => go(current - 1)}>
              <ChevronLeft size={18} />
            </button>
            {!allowed || !valid ? (
              <button className="primary" onClick={() => open(!allowed ? 'device' : 'edit')}>
                {!allowed ? '切换仪器' : '设置参考端'}
              </button>
            ) : (
              primary
            )}
            <button
              aria-label="下一步"
              title="下一步"
              disabled={current === steps.length - 1}
              onClick={() => go(current + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </footer>
      )}
      <footer className="statusbar">
        <button className="mode" onClick={() => open('device')} title="仪器设置">
          <i className={demo ? 'sim' : live ? 'configured' : ''} />
          {demo ? (en ? 'Demo' : '模拟') : live ? 'openEXP · ' + device.model : en ? 'Manual' : '手动录入'}
          <ChevronDown size={12} />
        </button>
        <em />
        <button
          className="mode"
          title="切换引导或工程师视图"
          aria-pressed={guided}
          onClick={() => {
            pref('guided', guided ? '' : '1')
            guide(!guided)
          }}
        >
          {en ? (guided ? 'Guided' : 'Engineer') : guided ? '引导' : '工程师'}
          <ChevronDown size={12} />
        </button>
        <em />
        <UsageButton show={() => open('usage')} />
        <em />
        <span className="statusBoard">{board.name}</span>
        {board.width > 0 && (
          <span className="sizeLabel">
            {+board.width.toFixed(2)} × {+board.height.toFixed(2)} mm
          </span>
        )}
        <span className={'saveState' + (saveState === '未保存' ? ' error' : '')}>
          {saveState === '已保存' && <Check size={13} />}{' '}
          {en
            ? saveState === '保存中'
              ? 'Saving'
              : saveState === '已保存'
                ? 'Saved'
                : 'Unsaved'
            : saveState}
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
          drawer={panel === 'ai'}
          wide={panel === 'report' || panel === 'explore'}
          title={(en ? englishTitles : titles)[panel]}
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
    root.render(
      <Workbench
        initial={{ ...p, mission: pause(p.mission), pending: undefined }}
        initialShell={shell}
        warning={warning}
        onReady={ready}
      />
    )
  })
}
