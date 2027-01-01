export type PartData = { ref: string; model: string; vendor: string; package: string }
export type Guide = { name: string; pages: string[]; size: number }
export type Extract = { name: string; page: number; text: string; score: number }
export function passages(docs: Guide[], q: string, limit = 20) {
  const terms = [
    ...new Set(
      q
        .toLowerCase()
        .split(/[\s,，、;；]+/)
        .filter((t) => t.length > 0)
    ),
  ].slice(0, 18)
  const best: Extract[] = []
  for (const d of docs)
    d.pages.forEach((page, i) => {
      if (!page.trim()) return
      const lower = page.toLowerCase()
      const hits = terms.map((t) => lower.indexOf(t)).filter((x) => x >= 0)
      if (terms.length && !hits.length) return
      const at = Math.max(0, (hits[0] || 0) - 100)
      best.push({ name: d.name, page: i + 1, text: page.slice(at, at + 480).trim(), score: hits.length })
    })
  return best.sort((a, b) => b.score - a.score).slice(0, limit)
}
