export type PartData = { ref: string; model: string; vendor: string; package: string }
export type Guide = { name: string; pages: string[]; size: number }
export type Extract = { name: string; page: number; text: string; score: number }
// Cache bounded, overlapping paragraphs in memory, never persist model embeddings.
type Chunk = { page: number; text: string; lower: string }
const cache = new WeakMap<Guide, Chunk[]>()
function chunks(d: Guide) {
  const old = cache.get(d)
  if (old) return old
  const rows: Chunk[] = []
  d.pages.forEach((s, i) => {
    for (let j = 0; j < s.length; j += 380) {
      const text = s.slice(j, j + 480).trim()
      if (text) rows.push({ page: i + 1, text, lower: text.toLowerCase() })
      if (j + 480 >= s.length) break
    }
  })
  cache.set(d, rows)
  return rows
}
export function passages(docs: Guide[], q: string, limit = 20) {
  const tokens = q.toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9_.+/-]+/gu) || []
  const terms = [
    ...new Set(
      tokens.flatMap((t) =>
        /\p{Script=Han}/u.test(t) && t.length > 2
          ? Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2))
          : [t]
      )
    ),
  ].slice(0, 42)
  const rows = docs.flatMap((d) => chunks(d).map((c) => ({ name: d.name, c, hits: [] as number[] })))
  const weights = terms.map((term, k) => {
    let df = 0
    for (const r of rows)
      if (r.c.lower.includes(term)) {
        r.hits.push(k)
        df++
      }
    return Math.log(1 + (rows.length - df + 0.5) / (df + 0.5))
  })
  const sorted = rows
    .filter((r) => r.hits.length || !terms.length)
    .map((r) => ({
      name: r.name,
      page: r.c.page,
      text: r.c.text,
      score: r.hits.reduce((a, k) => a + weights[k], 0),
    }))
    .sort((a, b) => b.score - a.score)
  const chosen: Extract[] = [],
    seen = new Set<string>()
  for (const r of sorted) {
    const k = JSON.stringify([r.name, r.page])
    if (seen.has(k)) continue
    seen.add(k)
    chosen.push(r)
    if (chosen.length >= limit) break
  }
  return chosen
}
