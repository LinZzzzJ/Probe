import { useState, useMemo } from 'react'
import { api, componentLocation, type Point } from './model'
import { passages, type PartData, type Guide } from './library'
import type { StudioProps } from './Studio'
export function Library({
  p,
  update,
  locate,
  locked,
}: Pick<StudioProps, 'p' | 'update'> & { locate: (pt: Point) => void; locked: (x: boolean) => void }) {
  const [q, set] = useState(''),
    [msg, note] = useState(''),
    [busy, wait] = useState(false)
  const material = p.bom || [],
    docs = p.docs || []
  const map = new Map(material.map((r) => [r.ref, r]))
  const parts = p.board.components.map((c) => ({ c, r: map.get(c.ref) }))
  const visible = parts.filter(({ c, r }) =>
    [c.ref, c.value, r?.model, r?.vendor, r?.package].join(' ').toLowerCase().includes(q.toLowerCase())
  )
  const results = useMemo(() => passages(docs, q), [p.docs, q])
  async function load(f: File) {
    wait(true)
    locked(true)
    note('')
    try {
      if (f.size > 16 * 1024 ** 2) throw Error('单份资料上限 16 MiB')
      const content = await new Promise<string>((ok, no) => {
        const r = new FileReader()
        r.onload = () => ok(String(r.result).split(',')[1])
        r.onerror = no
        r.readAsDataURL(f)
      })
      const data = await api<{ bom?: PartData[]; doc?: Guide }>('library', { name: f.name, content })
      if (data.bom) {
        update({ ...p, bom: data.bom })
        note(
          '已匹配 ' +
            p.board.components.filter((c) => data.bom!.some((x) => x.ref === c.ref)).length +
            ' 个器件'
        )
      }
      if (data.doc) {
        const next = [...docs.filter((x) => x.name !== f.name), data.doc]
        if (next.length > 30 || next.reduce((n, d) => n + d.pages.join('').length, 0) > 4e6)
          throw Error('资料库限 30 份或 400 万字')
        update({ ...p, docs: next })
        note('已索引 ' + data.doc.pages.length + ' 页')
      }
    } catch (e) {
      note((e as Error).message || '读取失败')
    } finally {
      wait(false)
      locked(false)
    }
  }
  return (
    <div className="sheetView">
      <label>
        导入 BOM 或设计资料
        <input
          disabled={busy}
          type="file"
          accept=".csv,.tsv,.pdf,.txt,.md"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void load(f)
            e.target.value = ''
          }}
        />
      </label>
      <small>
        BOM 使用 RefDes,MPN 两列，导入后替换对应表。文字版 PDF、TXT、MD 按文件名更新。仅本地提取文字。
      </small>
      {(busy || msg) && <p role="status">{busy ? '正在提取文字…' : msg}</p>}
      <input
        placeholder="搜索器件或资料关键词"
        aria-label="资料检索"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <h3>
        器件　{visible.length} / {parts.length}
      </h3>
      <div className="rows" style={{ maxHeight: 200 }}>
        {visible.slice(0, 300).map(({ r, c }, i) => (
          <button className="row" key={i} disabled={busy} onClick={() => locate(componentLocation(c))}>
            <b>{c.ref}</b>
            <span className="grow">{r?.model || c.value}</span>
            <small>{r ? [r.vendor, r.package].join(' · ') : c.module}</small>
          </button>
        ))}
      </div>
      {docs.length > 0 && (
        <>
          <h3>资料　{docs.length}</h3>
          <div className="pills">
            {docs.map((d) => (
              <button
                disabled={busy}
                key={d.name}
                title="从资料库移除"
                onClick={() => {
                  if (confirm('从本工程移除 ' + d.name + ' 的文字索引？'))
                    update({ ...p, docs: docs.filter((t) => t !== d) })
                }}
              >
                {d.name} ×
              </button>
            ))}
          </div>
          {results.map((r) => (
            <details key={r.name + '-' + r.page}>
              <summary>
                {r.name} · 第 {r.page} 页
              </summary>
              <p>{r.text}</p>
            </details>
          ))}
          {!results.length && <p>没有匹配文字</p>}
        </>
      )}
    </div>
  )
}
