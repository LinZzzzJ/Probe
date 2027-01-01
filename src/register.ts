import type { XY } from './model'
// Project a normalized rectangle to four clockwise board corners.
export function register(c: XY[]) {
  if (c.length !== 4 || c.some((p) => ![p.x, p.y].every(Number.isFinite))) return
  for (let i = 0; i < 4; i++) {
    const a = c[i],
      b = c[(i + 1) % 4],
      d = c[(i + 2) % 4]
    if ((b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x) < 0.003) return
  }
  const [a, b, d, e] = c
  const u = b.x - d.x,
    v = e.x - d.x,
    w = b.y - d.y,
    z = e.y - d.y
  const dx = a.x - b.x + d.x - e.x,
    dy = a.y - b.y + d.y - e.y
  const det = u * z - v * w,
    g = (dx * z - dy * v) / det,
    h = (u * dy - w * dx) / det
  return (x: number, y: number) => {
    const k = g * x + h * y + 1
    return {
      x: (a.x * (1 - x - y) + b.x * x * (1 + g) + e.x * y * (1 + h)) / k,
      y: (a.y * (1 - x - y) + b.y * x * (1 + g) + e.y * y * (1 + h)) / k,
    }
  }
}
