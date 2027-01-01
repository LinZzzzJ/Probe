import { useEffect, useMemo, useState } from 'react'
import type { Project } from './storage'
import { componentLocation, type Point, type Board, type XY } from './model'
import { register } from './register'
import './sheet.css'
export function Sheet({ board: b, pt, locate }: { board: Board; pt?: Point; locate: (p: Point) => void }) {
  const refs = b.schematic.refs
  const [sheet, select] = useState(
      refs.find((r) => r.ref === pt?.ref.split('.')[0])?.sheet || refs[0]?.sheet || ''
    ),
    [q, set] = useState(''),
    [zoom, scale] = useState(1)
  const items = refs.filter((c) => c.sheet === sheet && c.at),
    lines = b.schematic.wires?.filter((l) => l.sheet === sheet) ?? []
  const parts = useMemo(() => new Map(b.components.filter((c) => c.schematic).map((c) => [c.ref, c])), [b])
  const points = items.map((c) => c.at!).concat(lines.flatMap((l) => [l.a, l.b]))
  const xs = points.map((a) => a[0]),
    ys = points.map((a) => a[1])
  const range = (a: number[]) =>
    a.reduce(([l, h], x) => [Math.min(l, x), Math.max(h, x)], [Infinity, -Infinity])
  const [x, x2] = range(xs),
    [y, y2] = range(ys)
  const selected = (r: string) =>
    r === pt?.ref.split('.')[0] || !!parts.get(r)?.pads.some((p) => p.net === pt?.net)
  const list = refs.filter(
    (c) => c.sheet === sheet && (c.ref + ' ' + c.value).toLowerCase().includes(q.toLowerCase())
  )
  if (!refs.length) return <p>没有图纸数据。请一起导入 PCB 和原理图。</p>
  return (
    <div className="sheetView">
      <div className="between">
        <select aria-label="图页" value={sheet} onChange={(e) => select(e.target.value)}>
          {[...new Set(refs.map((r) => r.sheet))].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        {items.length > 0 && (
          <div className="studioRow">
            <button onClick={() => scale(Math.max(1, zoom - 1))}>−</button>
            {zoom}×<button onClick={() => scale(Math.min(6, zoom + 1))}>＋</button>
          </div>
        )}
      </div>
      {items.length > 0 ? (
        <>
          <div className="drawing">
            <svg
              style={{ width: zoom * 100 + '%' }}
              viewBox={[x - 9, y - 7, x2 - x + 18, y2 - y + 14].join(' ')}
            >
              {lines.map((l, i) => (
                <line
                  key={i}
                  x1={l.a[0]}
                  x2={l.b[0]}
                  y1={l.a[1]}
                  y2={l.b[1]}
                  stroke="var(--green)"
                  strokeWidth={0.3}
                />
              ))}
              {items.map((r, i) => {
                const c = parts.get(r.ref)
                return (
                  <g
                    key={i}
                    transform={'translate(' + r.at!.join(' ') + ')'}
                    onClick={() => c && locate(componentLocation(c))}
                    style={{ cursor: c ? 'pointer' : 'default' }}
                  >
                    <title>{r.ref + ' · ' + r.value}</title>
                    <rect
                      x={-5}
                      y={-2.4}
                      width="10"
                      height="4.8"
                      rx=".65"
                      fill={selected(r.ref) ? 'var(--action)' : 'var(--float)'}
                      stroke={c ? 'var(--blue)' : 'var(--stroke)'}
                      strokeWidth=".25"
                    />
                    <text
                      fontSize="2.3"
                      textAnchor="middle"
                      y=".85"
                      fill={selected(r.ref) ? 'white' : 'var(--ink)'}
                    >
                      {r.ref}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>
          <small>原图坐标与线段 · 符号简化　{pt && !pt.component && '高亮 ' + pt.net}</small>
        </>
      ) : (
        <p>该图纸只有位号索引。点选已匹配的位号定位 PCB。</p>
      )}
      <input aria-label="搜索图纸" placeholder="位号或型号" value={q} onChange={(e) => set(e.target.value)} />
      <div className="rows">
        {list.slice(0, 300).map((r, i) => {
          const c = parts.get(r.ref)
          return (
            <button key={i} className="row" disabled={!c} onClick={() => c && locate(componentLocation(c))}>
              <b className={selected(r.ref) ? 'link' : ''}>{r.ref}</b>
              <span className="grow">{r.value}</span>
              <small>{c ? '定位 PCB' : '未匹配'}</small>
            </button>
          )
        })}
      </div>
    </div>
  )
}
import { Camera, Vision } from './Vision'
export function Photo({
  p,
  update,
  pt,
  config,
  locked,
  settings,
}: {
  p: Project
  update: (v: Project) => void
  pt?: Point
  config: import('./model').ApiConfig
  locked: (v: boolean) => void
  settings: () => void
}) {
  const [markAt, highlight] = useState<XY>(),
    [busy, lock] = useState(false)
  function wait(v: boolean) {
    locked(v)
    lock(v)
  }
  function load(f: File) {
    choose(f)
    set([])
    mark(false)
    fail('')
    highlight(undefined)
  }

  const [file, choose] = useState(p.photo?.file),
    [corners, set] = useState<XY[]>(p.photo?.corners || []),
    [url, image] = useState(''),
    [error, fail] = useState(''),
    [saved, mark] = useState(false)
  useEffect(() => {
    if (!file) return
    const u = URL.createObjectURL(file)
    image(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  const f = register(corners),
    b = p.board
  if (!b.width) return <p>请先导入带板框的 PCB。</p>
  return (
    <div className="sheetView">
      <label>
        板卡正面 · JPG / PNG
        <input
          type="file"
          disabled={busy}
          accept="image/jpeg,image/png"
          onChange={(e) => {
            const next = e.target.files?.[0]
            if (!next) return
            if (!['image/png', 'image/jpeg'].includes(next.type) || next.size > 16 * 1024 ** 2) {
              fail('请选择 16 MiB 以内的 JPG 或 PNG')
              return
            }
            highlight(undefined)
            choose(next)
            set([])
            mark(false)
            fail('')
          }}
        />
      </label>
      {!busy && <Camera choose={load} />}
      {url && (
        <>
          <p>
            {corners.length < 4
              ? '按设计方向依次点选四角 · ' + ['左上', '右上', '右下', '左下'][corners.length]
              : f
                ? '已投影正面测点，请用已知位置复核。'
                : '四角顺序不正确，请重选。'}
          </p>
          <div className="boardPhoto">
            <img
              src={url}
              alt="正面板卡"
              onError={() => fail('无法解码照片')}
              onClick={(e) => {
                if (corners.length >= 4) return
                const r = e.currentTarget.getBoundingClientRect()
                set([...corners, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }])
                mark(false)
              }}
            />
            {markAt && (
              <span className="aim" style={{ left: markAt.x * 100 + '%', top: markAt.y * 100 + '%' }} />
            )}
            {corners.map((a, i) => (
              <i key={i} style={{ left: a.x * 100 + '%', top: a.y * 100 + '%' }}>
                {i + 1}
              </i>
            ))}
            {f &&
              [pt, p.steps[p.current]?.ground].map((a, i) => {
                if (!a || a.side !== 'top') return null
                const z = f(a.x / b.width, a.y / b.height)
                return (
                  <strong key={i} style={{ left: z.x * 100 + '%', top: z.y * 100 + '%' }}>
                    {a.ref}
                  </strong>
                )
              })}
          </div>
          <div className="studioRow">
            <button
              onClick={() => {
                highlight(undefined)
                set(corners.slice(0, -1))
                mark(false)
              }}
              disabled={busy || !corners.length}
            >
              撤销
            </button>
            <button
              disabled={busy}
              onClick={() => {
                highlight(undefined)
                set([])
                mark(false)
              }}
            >
              重新对齐
            </button>
            <button
              className="primary compact"
              disabled={busy || !f || !file || !!error}
              onClick={() => {
                if (file) {
                  update({ ...p, photo: { file, corners } })
                  mark(true)
                }
              }}
            >
              {saved ? '已应用' : '保存对齐'}
            </button>
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      <small>默认仅在本机使用照片。透视投影不校正镜头畸变，器件中心仅用于定位。</small>
      {f && file && !error && (
        <Vision
          board={b}
          file={file}
          corners={corners}
          initial={config}
          locked={wait}
          highlight={highlight}
          settings={settings}
        />
      )}
    </div>
  )
}
