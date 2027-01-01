import {
  type Board,
  type Component,
  type Point,
  type Side,
  type XY,
  componentLocation,
  padPoints,
} from './model'
export type Projector = (p: Point) => XY
export type Hit = { point: Point; part: Component }

export function inspectBoard(board: Board) {
  const pads: Hit[] = [],
    nets = new Map<string, Point[]>()
  for (const part of board.components) {
    for (const point of padPoints(part)) {
      if (!board.demo || part.pads.length === 1) pads.push({ point, part })
      const group = nets.get(point.net) ?? []
      group.push(point)
      nets.set(point.net, group)
    }
  }
  pads.sort((a, b) => a.point.x - b.point.x)
  const parts = [...board.components].sort((a, b) => a.w * a.h - b.w * b.h)
  // A board surface is an affine plane under our orthographic camera.
  function pick(x: number, y: number, side: Side, project: Projector, showParts: boolean) {
    const ref = { x: 0, y: 0, side, ref: '', net: '' }
    const o = project(ref),
      u = project({ ...ref, x: 1 }),
      v = project({ ...ref, y: 1 })
    const a = u.x - o.x,
      b = u.y - o.y,
      c = v.x - o.x,
      d = v.y - o.y
    const det = a * d - b * c
    if (!det) return
    const px = ((x - o.x) * d - (y - o.y) * c) / det,
      py = ((y - o.y) * a - (x - o.x) * b) / det
    let dist = 10,
      hit: Hit | undefined
    const radius = (dist * Math.hypot(d, c)) / Math.abs(det)
    let l = 0,
      r = pads.length
    while (l < r) {
      const mid = (l + r) >>> 1
      if (pads[mid].point.x < px - radius) l = mid + 1
      else r = mid
    }
    for (let i = l; i < pads.length && pads[i].point.x <= px + radius; i++) {
      const p = pads[i].point
      if (p.side !== side) continue
      const pos = project(p),
        distance = Math.hypot(pos.x - x, pos.y - y)
      if (distance < dist) {
        dist = distance
        hit = pads[i]
      }
    }
    if (hit || !showParts) return hit
    for (const part of parts) {
      if (part.side !== side) continue
      const dx = px - part.x,
        dy = py - part.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) > (part.w + part.h) * 0.5) continue
      const rad = (part.rotation * Math.PI) / 180,
        co = Math.cos(rad),
        si = Math.sin(rad)
      if (Math.abs(dx * co + dy * si) <= part.w / 2 && Math.abs(dy * co - dx * si) <= part.h / 2)
        return { point: componentLocation(part), part }
    }
  }
  return { pick, nets }
}
export function outline(part: Component, project: Projector) {
  const angle = (part.rotation * Math.PI) / 180,
    co = Math.cos(angle),
    si = Math.sin(angle)
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
    .map(([i, j]) => {
      const a = (i * part.w) / 2,
        b = (j * part.h) / 2
      const q = project({
        ...componentLocation(part),
        x: part.x + a * co - b * si,
        y: part.y + a * si + b * co,
      })
      return q.x + ',' + q.y
    })
    .join(' ')
}
