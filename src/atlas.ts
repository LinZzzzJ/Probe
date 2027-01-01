import { classify, graph, rail, upstream } from './topology'
import type { Project } from './storage'
import type { Evidence } from './reasoning'
import { latestByStep } from './workflow'
import { type Mode } from './model'
export function functionOf(net: string) {
  const n = net.split('/').at(-1)!.toUpperCase()
  if (/^(AGND|GND|DGND|PGND|VSS|0V)$/.test(n)) return '参考地'
  if (/NRST|RESET|RST[BN]?$/.test(n)) return '复位'
  if (/SWD|SWCLK|JTAG|BOOT|TDI|TDO|TMS|TCK/.test(n)) return '下载与启动'
  if (/CLK|OSC|MCO|XTAL|CLOCK/.test(n)) return '时钟'
  if (/SCL|SDA|MOSI|MISO|RXD?|TXD?|USART|UART|CAN|USB_D|SPI|I2C/.test(n)) return '通信'
  if (rail(n)) return '供电'
  if (/ADC|DAC|AIN|VREF/.test(n)) return '模拟信号'
  return '其他'
}
export function atlas(p: Project, mode: Mode) {
  const g = graph(p.board, p.bom, p.links),
    last = latestByStep(p.history.filter((r) => r.mode === mode))
  const parts = new Map(p.bom?.map((b) => [b.ref, b]))
  const byNet = new Map<string, number[]>()
  p.steps.forEach((s, i) => {
    let a = byNet.get(s.point.net) || []
    a.push(i)
    byNet.set(s.point.net, a)
  })
  const nets = Array.from(g.nets, ([name, pads]) => {
    const tests = byNet.get(name) || []
    const verdicts = tests.map((i) => last.get(p.steps[i].id)?.verdict)
    const status = !tests.length
      ? '无步骤'
      : verdicts.includes('异常')
        ? '异常'
        : verdicts.includes('待确认')
          ? '待确认'
          : verdicts.every((v) => v === '通过')
            ? '已测通过'
            : '待测'
    return { name, pads, tests, status, role: functionOf(name) }
  })
  const summary = p.board.components.map((c) => ({
    c,
    model: parts.get(c.ref)?.model || c.value,
    role: classify(c, parts.get(c.ref)),
    nets: [...new Set(c.pads.map((p) => p.net).filter(Boolean))],
  }))
  const groups = [...new Set(nets.map((x) => x.role))]
  return { nets, groups, summary, g, parents: (net: string) => upstream(net, g.links) }
}
export function netEvidence(a: ReturnType<typeof atlas>, ref: string): Evidence[] {
  const c = a.summary.find((x) => x.c.ref === ref)
  if (!c) return []
  const rows = [
    ref + ' · ' + c.model + ' · 推测功能 ' + c.role + ' · 原理图' + (c.c.schematic ? '已关联' : '未匹配'),
  ]
  for (const n of a.nets.filter((n) => c.nets.includes(n.name)).slice(0, 24)) {
    const neighbors = n.pads.slice(0, 24).map((t) => t.ref)
    const direct = a.g.links.filter((x) => x.to === n.name).map((x) => x.from + ' 经 ' + x.ref)
    rows.push(
      [
        n.name,
        '网络名推断 ' + n.role,
        '连接 ' + neighbors.join('、'),
        n.status,
        direct.length ? '已确认输入 ' + direct.join('、') : '未确认方向',
      ].join(' · ')
    )
  }
  return rows.map((text, i) => ({ id: 'E' + (3000 + i), group: '器件网络', text: text.slice(0, 790) }))
}
