import { metered } from './quota'
import { track, currentProject } from './usage'
export type Side = 'top' | 'bottom'
export type XY = { x: number; y: number }
export type Pad = XY & { side?: Side; number: string; net: string; w: number; h: number; rotation: number }
export type Component = XY & {
  ref: string
  value: string
  w: number
  h: number
  rotation: number
  side: Side
  module: string
  pads: Pad[]
  schematic: boolean
}
export type Board = {
  name: string
  format: string
  width: number
  height: number
  components: Component[]
  nets: string[]
  warnings: string[]
  schematic: {
    wires?: { sheet: string; a: number[]; b: number[] }[]
    refs: { ref: string; value: string; sheet: string; at?: number[] }[]
    matched: number
  }
  tracks: { x1: number; y1: number; x2: number; y2: number; side: Side; width: number; net: string }[]
  demo?: boolean
}
export type Mode = 'demo' | 'manual' | 'openexp'
export type Quantity = 'dc_voltage' | 'resistance' | 'frequency' | 'peak_to_peak'
export const measures = {
  dc_voltage: { label: '直流电压', code: 'DCV', unit: 'V', scale: 1 },
  resistance: { label: '电阻', code: '2WR', unit: 'Ω', scale: 1 },
  peak_to_peak: { label: '峰峰值', code: 'Vpp', unit: 'V', scale: 1 },
  frequency: { label: '频率', code: 'FREQ', unit: 'Hz', scale: 1 },
}
export type Point = XY & { component?: boolean; ref: string; net: string; side: Side }
export type Step = {
  id: string
  title: string
  group: string
  quantity: Quantity
  point: Point
  ground?: Point
  range?: [number, number]
  sample?: number
  note: string
  basis?: string
  next?: string
  troubleshoot?: string
}
export type RecordEntry = {
  capture?: { job?: string; parallel?: boolean; readings: import('./pilot').Reading[] }
  auxiliary?: string
  setup?: string
  instrumentId?: string
  step: Step
  when: string
  mode: Mode
  value: number
  device: string
  verdict: Verdict
}
export type Verdict = '通过' | '异常' | '待确认'
export type Session = { board: Board; steps: Step[]; history: RecordEntry[]; current: number }
export type ApiConfig = { provider: 'openai' | 'anthropic'; baseUrl: string; model: string; apiKey: string }
export type DeviceConfig = {
  mode: Mode
  model: string
  resource: string
  fault: boolean
  kind: 'scope' | 'meter'
  channel: number
  quantities: Quantity[]
}
export type DeviceStatus = {
  available: boolean
  message: string
  models: { id: string; label: string; channels: number; kind: 'scope' | 'meter'; quantities: Quantity[] }[]
}
export const requiresScope = (s: Step) =>
  s.quantity === 'peak_to_peak' || (s.quantity === 'frequency' && (s.range?.[1] ?? 0) > 1e6)
export function compatible(s: Step, device: DeviceConfig) {
  return (
    device.mode !== 'openexp' ||
    (device.quantities.includes(s.quantity) && (!requiresScope(s) || device.kind === 'scope'))
  )
}
export const sources = { demo: '模拟', manual: '手动', openexp: 'openEXP' }
export const pointName = (p?: Point) =>
  p ? p.ref + (p.net && p.net !== p.ref ? ' · ' + p.net : '') : '未指定'
export function judge(s: Step, v: number): Verdict {
  if (!Number.isFinite(v) || !s.range) return '待确认'
  return v >= s.range[0] && v <= s.range[1] ? '通过' : '异常'
}
export const units = (s: Step) => measures[s.quantity].unit
export const pretty = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 8 })
export function limits(s: Step) {
  return s.range ? pretty(s.range[0]) + ' – ' + pretty(s.range[1]) + ' ' + units(s) : '未设置'
}
export function makeEntry(step: Step, value: number, mode: Mode, device: string): RecordEntry {
  return { step, value, mode, device, when: new Date().toISOString(), verdict: judge(step, value) }
}
export const latest = (h: RecordEntry[], s: Step) => h.findLast((r) => r.step.id === s.id)
export const measurementName = (s: Step, d: DeviceConfig) =>
  d.mode === 'openexp'
    ? d.model + (d.kind === 'scope' ? ' · CH' + d.channel : '')
    : requiresScope(s)
      ? '数字示波器'
      : '数字万用表'
export function demoSession(): Session {
  const pt = (ref: string, net: string, x: number, y: number): Point => ({ ref, net, x, y, side: 'top' })
  const ground = pt('TP1', 'GND', 65.5, 43)
  function test(
    title: string,
    group: string,
    point: Point,
    range: [number, number],
    sample: number,
    note: string,
    basis: string,
    troubleshoot: string,
    quantity: Quantity = 'dc_voltage',
    next?: string
  ): Step {
    return {
      id: title,
      title,
      group,
      point,
      ground,
      range,
      sample,
      note,
      basis,
      troubleshoot,
      quantity,
      next,
    }
  }
  const steps = [
    test(
      '上电前检查',
      '电源系统',
      pt('TP2', '5V_IN', 13.8, 16),
      [1000, 10000000],
      4860,
      '断开所有供电并确认已放电，再检查输入端对地电阻。',
      '示例板断电放电后的验收记录，非通用短路判据。',
      '保持断电，核实表笔位置和外接负载。',
      'resistance'
    ),
    test(
      '5V 输入电压',
      '电源系统',
      pt('TP2', '5V_IN', 13.8, 16),
      [4.75, 5.25],
      5.018,
      '在示例板正常供电状态下，检查 USB 输入电压。',
      '示例板输入要求 5 V ±5%。',
      '核实供电和连接器两侧的压差。'
    ),
    test(
      '3.3V 电源测试',
      '电源系统',
      pt('TP3', '3V3', 27.2, 16),
      [3.135, 3.465],
      3.298,
      '检查稳压芯片 U2 的输出电压是否正常。',
      '示例板在额定负载下要求 3.3 V ±5%。此项仅检查直流电平。',
      '先复核接触位置，再检查 U2 的 5V 输入。若输入正常，继续核对使能及负载。',
      'dc_voltage',
      '5V 输入电压'
    ),
    test(
      '复位信号',
      '主控系统',
      pt('TP4', 'NRST', 35.5, 40.5),
      [3, 3.465],
      3.269,
      '保持复位键松开，确认复位引脚维持高电平。',
      '示例板正常运行时的静态高电平要求。',
      '检查复位按键是否卡住以及上拉电阻。',
      'dc_voltage',
      '3.3V 电源测试'
    ),
    test(
      '系统时钟',
      '主控系统',
      pt('TP5', 'MCO', 59, 15),
      [7999200, 8000800],
      8000012,
      '确认示例固件已打开 MCO 输出，再测量频率。',
      '示例固件 MCO 为 8 MHz ±100 ppm，仪表须支持该频率。',
      '核对固件时钟输出配置和仪表频率范围。',
      'frequency',
      '复位信号'
    ),
    test(
      'UART 空闲电平',
      '通信接口',
      pt('TP6', 'TX', 73, 18),
      [2.9, 3.465],
      3.287,
      '暂停数据发送，检查 TX 空闲时的高电平。',
      '示例板串口空闲状态的电平要求，无法代替协议验证。',
      '检查引脚复用、反相配置和外部负载。',
      'dc_voltage',
      '3.3V 电源测试'
    ),
    test(
      'I²C 上拉电压',
      '通信接口',
      pt('TP7', 'SDA', 73, 31),
      [3, 3.465],
      3.294,
      '总线空闲时，检查 SDA 上拉电压。',
      '示例板总线空闲时的静态电平要求。',
      '检查上拉电阻及外设是否持续拉低 SDA。',
      'dc_voltage',
      '3.3V 电源测试'
    ),
    test(
      '指示灯控制',
      '外设电路',
      pt('TP8', 'LED_EN', 19, 42),
      [2.9, 3.465],
      3.276,
      '让示例固件常亮指示灯，检查使能引脚电压。',
      '示例板指示灯使能高电平要求。',
      '核对 GPIO 输出模式和驱动电路。',
      'dc_voltage',
      '3.3V 电源测试'
    ),
  ]
  const parts: Component[] = []
  function part(
    ref: string,
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    module: string,
    nets: string[]
  ) {
    parts.push({
      ref,
      value,
      x,
      y,
      w,
      h,
      module,
      schematic: true,
      rotation: 0,
      side: 'top',
      pads: nets.map((net, i) => ({ x, y, w: 1, h: 1, rotation: 0, number: String(i + 1), net })),
    })
  }
  part('U1', 'STM32F407VGT6', 46, 27, 14.4, 14.4, '主控系统', [
    '3V3',
    'GND',
    'MCO',
    'NRST',
    'TX',
    'SDA',
    'LED_EN',
  ])
  part('U2', 'LDO 3V3', 20.5, 20, 7, 4, '电源系统', ['5V_IN', '3V3', 'GND'])
  part('J1', 'USB-C', 4, 27, 8, 10, '电源系统', ['5V_IN', 'GND'])
  part('Y1', '8 MHz', 30, 30, 4, 8, '主控系统', ['OSC_IN', 'OSC_OUT'])
  part('SW1', 'RESET', 26, 40, 6, 6, '主控系统', ['NRST', 'GND'])
  part('J2', 'EXT', 81.5, 28, 5, 35, '通信接口', ['TX', 'SDA', 'GND'])
  part('D1', 'LED', 14, 42, 2, 1, '外设电路', ['LED_EN', 'GND'])
  const points = [ground, ...steps.slice(1).map((s) => s.point)]
  points.forEach((p) =>
    part(p.ref, p.net, p.x, p.y, 1.9, 1.9, steps.find((s) => s.point.ref === p.ref)?.group || '电源系统', [
      p.net,
    ])
  )
  const board: Board = {
    demo: true,
    name: 'STM32F407',
    format: '示例工程 · Rev A',
    width: 86,
    height: 56,
    components: parts,
    nets: [...new Set(parts.flatMap((c) => c.pads.map((p) => p.net)))],
    warnings: [],
    schematic: {
      refs: parts.map((c) => ({ ref: c.ref, value: c.value, sheet: 'Main' })),
      matched: parts.length,
    },
    tracks: [],
  }
  return {
    board,
    steps,
    current: 2,
    history: steps.slice(0, 2).map((s) => makeEntry(s, s.sample!, 'demo', '模拟万用表')),
  }
}
const gnd = /^(?:GND|0V|0|DGND|AGND|PGND|VSS)$/i
export function padPoints(c: Component): Point[] {
  return c.pads
    .filter((p) => p.net)
    .map((p) => ({
      x: p.x,
      y: p.y,
      net: p.net,
      side: p.side ?? c.side,
      ref: c.ref + (c.pads.length > 1 ? '.' + p.number : ''),
    }))
}
export function componentLocation(c: Component): Point {
  return { x: c.x, y: c.y, net: c.value, side: c.side, ref: c.ref, component: true }
}
export const samePoint = (a: Point, b: Point) =>
  !a.component &&
  !b.component &&
  a.ref === b.ref &&
  a.net === b.net &&
  a.side === b.side &&
  a.x === b.x &&
  a.y === b.y
export function allPoints(board: Board): Point[] {
  return board.components.flatMap(padPoints)
}
export function suggest(board: Board): Step[] {
  // Rank labelled test pads before small component pins. Do not infer acceptance criteria.
  const rank = (r: string) => (/^TP|^TEST/i.test(r) ? 0 : /^J|^CN/i.test(r) ? 1 : /^[RC]/i.test(r) ? 2 : 3)
  const points = allPoints(board).sort((a, b) => rank(a.ref) - rank(b.ref))
  const ground = points.find((p) => /^GND$/i.test(p.net))
  const seen = new Set<string>(),
    steps: Step[] = []
  const parts = new Map(board.components.map((c) => [c.ref, c]))
  for (const p of points) {
    if (gnd.test(p.net) || seen.has(p.net)) continue
    const power = /^\+?(VDD|VCC|VIN|VBUS|VBAT|VSYS|\d+V|\d+\.\d+V|VOUT)/i.test(p.net)
    if (!power && rank(p.ref) > 0) continue
    if (steps.length >= 250) break
    seen.add(p.net)
    const isClock = /^(MCO|SYSCLK|CLKOUT)(?:\d|_|$)/i.test(p.net)
    const comp = parts.get(p.ref) || parts.get(p.ref.slice(0, p.ref.lastIndexOf('.')))
    steps.push({
      id: 'net-' + p.net,
      title: p.net + (isClock ? ' 频率' : ' 电压'),
      group: power ? '电源网络' : comp?.module || '测试点',
      point: p,
      ground,
      quantity: isClock ? 'frequency' : 'dc_voltage',
      note: isClock
        ? '确认是缓冲时钟输出，核实探头带宽、参考地和固件配置。'
        : '候选直流测点。请按图纸核对参考地、供电状态、可接触性与测试条件。',
    })
  }
  const rankStep = (s: Step) =>
    s.group === '电源网络' ? (/VIN|VBUS|_IN/i.test(s.point.net) ? 0 : 1) : s.group.includes('复位') ? 2 : 3
  return steps.sort((a, b) => rankStep(a) - rankStep(b))
}
export async function api<T>(path: string, data?: object): Promise<T> {
  const project = currentProject()
  const execute = async () => {
    const start = performance.now()
    let ok = false,
      usage: unknown
    try {
      const resp = await fetch(
        '/api/' + path,
        data
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
          : {}
      )
      const result = await resp.json().catch(() => ({ error: '本地服务返回了无效响应' }))
      usage = result?.usage
      if (!resp.ok || result.error) throw new Error(result.error || '本地服务不可用')
      ok = true
      return result
    } finally {
      if (path === 'ai' && data) track(data, performance.now() - start, ok, usage, project)
    }
  }
  return path === 'ai' && data ? metered(data, execute) : execute()
}
export function csv(session: Session, mission?: Pick<import('./mission').Mission, 'proof' | 'goal'>) {
  const escape = (v: string | number) =>
    '"' + (typeof v === 'string' && /^\s*[=+@-]/.test(v) ? "'" : '') + String(v).replaceAll('"', '""') + '"'
  const rows = [
    [
      '工程',
      '时间',
      '步骤',
      '测点',
      '参考',
      '测量模式',
      '范围',
      '数值',
      '单位',
      '判定',
      '来源',
      '设备',
      '依据',
      '辅助读数与条件',
      ...(mission ? ['调试目标', '功能验收'] : []),
    ],
    ...session.history.map((r) => [
      session.board.name,
      r.when,
      r.step.title,
      pointName(r.step.point),
      pointName(r.step.ground),
      measures[r.step.quantity].label,
      limits(r.step),
      r.value,
      units(r.step),
      r.verdict,
      sources[r.mode],
      r.device,
      r.step.basis || '',
      [r.setup, r.auxiliary].filter(Boolean).join(' · '),
      ...(mission ? [mission.goal, mission.proof || '待验证'] : []),
    ]),
  ]
  return '\ufeff' + rows.map((row) => row.map(escape).join(',')).join('\r\n')
}
