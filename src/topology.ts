import type { Board, Component, Point } from './model'
import { padPoints } from './model'
import type { PartData } from './library'
export type Link = { ref: string; from: string; to: string }
export const rail = (s: string) =>
  /^(?:V(IN|CC|DD|BUS|BAT|CORE|OUT|IO|SYS|REF|AUX)|AVDD|DVDD|[+\-]?\d+(?:\.\d+)?V\d*)/i.test(
    s.split('/').at(-1)!
  )
export function classify(c: Component, part?: PartData) {
  const s = c.value + ' ' + (part?.model || '')
  for (const [re, title] of [
    [/LDO|REGULATOR|BUCK|BOOST|DC.?DC|TPS\d|1117|SY8|XC62/i, '电源转换'],
    [/FPGA|STM32|MCU|ESP32|XC7|ZYNQ|RP2040|ATMEGA/i, '数字核心'],
    [/SRAM|FLASH|DDR|EEPROM|W25Q|AT24|LPDDR/i, '存储'],
    [/ADC|DAC|OPAMP|OPA\d|LM35[8-9]|TL07|LM324|INA\d/i, '模拟采集'],
    [/ESD|TVS|FUSE|PTC|SMBJ|POLYFUSE/i, '保护'],
    [/MOSFET|IGBT|GATE.DRIVER|DRV\d/i, '功率驱动'],
    [/SENSOR|BME\d|BMI\d|BMP\d|SHT\d/i, '传感'],
    [/TRANSCEIVER|RS485|MAX48|CH34|CAN|RS232/i, '通信接口'],
  ] as const)
    if (re.test(s)) return title
  return c.module || '其他'
}
const input = (n: string) => /VIN|VBUS|VBAT|_IN$|^VSYS/i.test(n)
export function graph(b: Board, bom: PartData[] = [], links: Link[] = []) {
  const catalog = new Map(bom.map((x) => [x.ref, x]))
  const nets = new Map<string, Point[]>(),
    modules = new Map<string, Component[]>(),
    info = new Map<string, string[]>()
  const candidate: Link[] = []
  for (const c of b.components) {
    const mod = classify(c, catalog.get(c.ref))
    const group = modules.get(mod) ?? []
    group.push(c)
    modules.set(mod, group)
    const pads = padPoints(c)
    const names = [...new Set(pads.map((p) => p.net))]
    info.set(c.ref, names)
    for (const p of pads) {
      const items = nets.get(p.net) ?? []
      items.push(p)
      nets.set(p.net, items)
    }
    const supplies = names.filter(rail)
    if (mod === '电源转换' && supplies.length === 2 && supplies.filter(input).length === 1) {
      candidate.push({ ref: c.ref, from: supplies.find(input)!, to: supplies.find((t) => !input(t))! })
    }
  }
  const valid = links.filter(
    (l) => l.from !== l.to && info.get(l.ref)?.includes(l.from) && info.get(l.ref)?.includes(l.to)
  )
  return {
    nets,
    modules,
    info,
    links: valid,
    candidate: candidate.filter((c) => !valid.some((v) => v.ref === c.ref)),
  }
}
export function upstream(net: string, links: Link[]) {
  const seen = new Set([net]),
    queue = [net]
  for (const n of queue)
    for (const l of links)
      if (l.to === n && !seen.has(l.from)) {
        seen.add(l.from)
        queue.push(l.from)
      }
  return queue.slice(1)
}
export function connect(links: Link[], l: Link, info: Map<string, string[]>) {
  if (!info.get(l.ref)?.includes(l.from) || !info.get(l.ref)?.includes(l.to))
    throw Error('连接必须来自该器件的两个网络')
  if (!l.from || !l.to || l.from === l.to || upstream(l.from, links).includes(l.to))
    throw Error('依赖形成环路，请检查方向')
  if (links.some((e) => e.ref === l.ref && e.to === l.to && e.from === l.from)) return links
  return [...links, l]
}
