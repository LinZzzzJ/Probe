import { z } from 'zod'
import type { Project } from './storage'
import { judge, units } from './model'
import { analyze } from './signal'

// Wire format 1. Payload length and attachments are validated before any rendering or persistence.
const text = z.string().max(65536),
  num = z.number(),
  xy = { x: num, y: num },
  size = { w: num, h: num, rotation: num }
const side = z.enum(['top', 'bottom'])
const point = z.object({ ...xy, side, component: z.boolean().optional(), ref: text, net: text })
const pad = z.object({ ...xy, ...size, side: side.optional(), net: text, number: text })
const component = z.object({
  ...xy,
  ...size,
  side,
  ref: text,
  value: text,
  module: text,
  schematic: z.boolean(),
  pads: z.array(pad).max(60000),
})
const pair = z.tuple([num, num])
const board = z.object({
  name: text,
  format: text,
  width: num,
  height: num,
  demo: z.boolean().optional(),
  components: z.array(component).max(8000),
  nets: z.array(text),
  warnings: z.array(text),
  schematic: z.object({
    matched: num,
    refs: z.array(z.object({ ref: text, value: text, sheet: text, at: pair.optional() })),
    wires: z.array(z.object({ sheet: text, a: pair, b: pair })).optional(),
  }),
  tracks: z
    .array(z.object({ x1: num, y1: num, x2: num, y2: num, width: num, side, net: text.default('') }))
    .max(50000),
})
const step = z.object({
  id: text.min(1),
  title: text,
  group: text,
  quantity: z.enum(['dc_voltage', 'resistance', 'frequency', 'peak_to_peak']),
  point,
  ground: point.optional(),
  range: pair.refine((a) => a[0] <= a[1]).optional(),
  sample: num.optional(),
  note: text,
  basis: text.optional(),
  next: text.optional(),
  troubleshoot: text.optional(),
})
const mode = z.enum(['manual', 'demo', 'openexp'])
const entry = z
  .object({
    step,
    when: text,
    mode,
    value: num,
    device: text,
    setup: text.optional(),
    auxiliary: text.optional(),
    capture: z
      .object({
        job: text.optional(),
        parallel: z.boolean().optional(),
        readings: z
          .array(
            z.object({
              model: text,
              channel: z.int().positive().optional(),
              label: text,
              unit: text,
              value: num,
              at: z.int().min(0).max(8640000000000000),
            })
          )
          .min(1)
          .max(4),
      })
      .optional(),
    instrumentId: text.optional(),
    verdict: z.enum(['异常', '通过', '待确认']),
  })
  .refine(
    (r) =>
      judge(r.step, r.value) === r.verdict &&
      (!r.capture ||
        (r.capture.readings[0].value === r.value &&
          r.capture.readings[0].unit === units(r.step) &&
          r.capture.readings[0].at === Date.parse(r.when)))
  )
const conditions = z.object({ revision: text, setup: text, serial: text })
const study = z.object({
  summary: text,
  claims: z.array(z.object({ title: text, why: text, refs: z.array(text), test: text })).max(6),
  order: z.array(text).max(40),
  missing: z.array(text),
})
const investigation = z.object({
  when: text,
  model: text,
  question: text,
  steps: z.array(text),
  evidence: z.array(z.object({ id: text, text, group: text })).max(100),
  study,
  review: z.object({ study, model: text, when: text }).optional(),
  prior: text.optional(),
  recordCount: z.int().nonnegative().optional(),
})
const attachment = z.object({
  name: z
    .string()
    .max(255)
    .regex(/^[^/\\\0]+$/),
  size: z.int().positive(),
  type: text,
})
const contents = z.object({
  board,
  steps: z.array(step).max(5000),
  current: z.int().nonnegative(),
  mode,
  history: z.array(entry).max(100000),
  mission: z
    .object({
      guided: z.boolean().optional(),
      goal: text,
      mode,
      start: z.int().nonnegative(),
      end: z.int().nonnegative().optional(),
      order: z.array(text).max(5000),
      active: z.boolean().transform(() => false),
      proof: text.optional(),
      reason: text.optional(),
    })
    .optional(),
  sequence: z.array(text).max(5000).optional(),
  conditions: conditions.optional(),
  reference: z.object({ conditions, when: text, rows: z.array(entry) }).optional(),
  cases: z
    .array(
      z.object({ origin: text, issue: text, point: text, action: text, mode: text, proof: text, when: text })
    )
    .max(100)
    .optional(),
  repairs: z
    .array(z.object({ when: text, point: text, issue: text, action: text, state: text, serial: text }))
    .optional(),
  links: z.array(z.object({ ref: text, from: text, to: text })).optional(),
  docs: z.array(z.object({ name: text, size: num, pages: z.array(z.string().max(1000000)) })).optional(),
  bom: z.array(z.object({ ref: text, model: text, vendor: text, package: text })).optional(),
  trace: z
    .object({
      t: z.array(num).max(250000),
      v: z.array(num).max(250000),
      label: text,
      step: text.optional(),
      when: text,
      notes: text,
    })
    .optional(),
  offset: z.object({ ...xy, z: num, angle: num }).optional(),
  investigations: z.array(investigation).max(30).optional(),
  file: attachment.optional(),
  photo: z.object({ file: attachment, corners: z.array(z.object(xy)).length(4) }).optional(),
})
const MiB = 1024 ** 2,
  magic = 'PROBE-1\n'
function meta(f: File) {
  return { name: f.name, type: f.type, size: f.size }
}
function validate(data: unknown) {
  const parsed = contents.safeParse(data)
  if (!parsed.success) throw Error('工程数据不符合格式 · ' + parsed.error.issues[0].path.join('.'))
  const p = parsed.data
  if (
    p.current >= Math.max(1, p.steps.length) ||
    new Set(p.steps.map((s) => s.id)).size !== p.steps.length ||
    (p.sequence && new Set(p.sequence).size !== p.sequence.length)
  )
    throw Error('测试步骤编号无效')
  const m = p.mission
  if (
    m &&
    (m.start > p.history.length ||
      (m.end !== undefined && (m.end < m.start || m.end > p.history.length)) ||
      new Set(m.order).size !== m.order.length)
  )
    throw Error('任务的记录范围或步骤无效')
  if (p.board.components.reduce((n, c) => n + c.pads.length, 0) > 60000) throw Error('板卡焊盘过多')
  if (p.trace) analyze(p.trace)
  if (p.file && (!/\.(stp|step|stl)$/i.test(p.file.name) || p.file.size > 64 * MiB))
    throw Error('结构附件无效')
  if (p.photo && (!['image/png', 'image/jpeg'].includes(p.photo.file.type) || p.photo.file.size > 16 * MiB))
    throw Error('照片附件无效')
  return p
}
export async function pack(p: Project) {
  const metadata = validate({
    ...p,
    file: p.file && meta(p.file),
    photo: p.photo && { ...p.photo, file: meta(p.photo.file) },
  })
  const data = new TextEncoder().encode(JSON.stringify(metadata))
  if (data.length > 64 * MiB) throw Error('工程数据超过 64 MiB，请分轮导出。')
  const length = new DataView(new ArrayBuffer(4))
  length.setUint32(0, data.length)
  const body = new Blob([
    magic,
    length.buffer,
    data,
    ...(p.file ? [p.file] : []),
    ...(p.photo ? [p.photo.file] : []),
  ])
  const digest = await crypto.subtle.digest('SHA-256', await body.arrayBuffer())
  return new Blob([digest, body], { type: 'application/octet-stream' })
}
export async function unpack(blob: Blob): Promise<Project> {
  if (blob.size < 46 || blob.size > 145 * MiB || (await blob.slice(32, 40).text()) !== magic)
    throw Error('请选择 Probe 工程备份。')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.slice(32).arrayBuffer()))
  const supplied = new Uint8Array(await blob.slice(0, 32).arrayBuffer())
  if (!digest.every((x, i) => x === supplied[i])) throw Error('校验失败，备份可能不完整。')
  const n = new DataView(await blob.slice(40, 44).arrayBuffer()).getUint32(0)
  if (n > 64 * MiB || n + 44 > blob.size) throw Error('工程长度无效')
  const { file, photo, ...p } = validate(JSON.parse(await blob.slice(44, 44 + n).text()))
  let offset = 44 + n
  function extract(a: z.infer<typeof attachment>) {
    const start = offset
    offset += a.size
    return new File([blob.slice(start, offset)], a.name, { type: a.type })
  }
  const restored: Project = {
    ...p,
    id: crypto.randomUUID(),
    updated: Date.now(),
    mode: p.mode === 'demo' && p.board.demo ? 'demo' : 'manual',
    file: file && extract(file),
    photo: photo && { file: extract(photo.file), corners: photo.corners },
  }
  if (offset !== blob.size) throw Error('附件长度无效')
  return restored
}
