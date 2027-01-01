import { api } from './model'
export type Values = Record<string, unknown>
export type Op = {
  key: string
  label: string
  group: string
  mode: 'query' | 'number' | 'choice' | 'native'
  unit: string
  sensitive: boolean
  params: Values
  limits?: [number, number][]
  choices?: string[]
}
export type Driver = {
  model: string
  brand: string
  family: string
  kind: string
  port: string
  channels: number
  ops: Op[]
}
export type Catalog = {
  dependencies?: { visa: string; serial: boolean; gui: boolean; capture: boolean }
  devices: Driver[]
  counts: { visa: number; actions: number; blocks: number; dedicated: number }
}
export type Slot = {
  bounds?: Record<string, number | undefined>
  id: string
  name: string
  model: string
  address: string
}
export type Assignment = {
  project: string
  step: string
  ref: string
  reference: string
  quantity: string
  point: string
}
export type BenchStep = {
  target?: Assignment
  id: string
  slot: string
  op: string
  params: Values
  gate?: (number | null)[]
}
export type Rack = { parallel?: boolean; guided?: boolean; slots: Slot[]; steps: BenchStep[] }
export const rackKey = 'probe-stations-05'
export function rack(): Rack {
  try {
    const a = JSON.parse(localStorage.getItem(rackKey) || 'null')
    if (a && Array.isArray(a.slots) && Array.isArray(a.steps)) return a
  } catch {}
  return { slots: [], steps: [] }
}
let cache: Promise<Catalog> | undefined
export function inventory(reload = false) {
  if (reload || !cache)
    cache = api<Catalog>('bench', { action: 'catalog' }).catch((e) => {
      cache = undefined
      throw e
    })
  return cache
}
export function filterBy(query: string, ...fields: string[]) {
  const hay = fields.join(' ').toLowerCase()
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w))
}
export function newSlot(d: Driver, slots: Slot[]): Slot {
  let n = 1
  while (slots.some((s) => s.name === (n === 1 ? d.model : d.model + ' · ' + n))) n++
  return {
    id: crypto.randomUUID(),
    name: n === 1 ? d.model : d.model + ' · ' + n,
    model: d.model,
    address: '',
  }
}
export function locationHint(port: string) {
  return port === 'VISA'
    ? 'USB…::INSTR 或 TCPIP0::…::inst0::INSTR'
    : port === 'TCP'
      ? 'IPv4:端口'
      : port === '串口'
        ? 'COM3'
        : '接口编号@目的IPv4:UDP端口'
}
export function highlight(d: Driver) {
  return d.kind === '示波器'
    ? 'scope'
    : d.kind === '数字万用表'
      ? 'meter'
      : d.kind.includes('发生器') || d.kind.includes('信号源')
        ? 'gen'
        : d.kind === '直流电源' || d.kind === '电子负载'
          ? 'power'
          : 'aux'
}
