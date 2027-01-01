import { useRef, useState } from 'react'
import { Box, Eye, EyeOff, SlidersHorizontal } from 'lucide-react'
import { type Board, type Point, pointName } from './model'
import type { BoardLayers } from './artwork'
import { type Hit, type Projector, outline } from './inspection'

export function BoardHover({
  hit,
  board,
  nets,
  project,
  w,
  h,
  tracks,
}: {
  hit: Hit
  board: Board
  nets: Map<string, Point[]>
  project: Projector
  w: number
  h: number
  tracks: boolean
}) {
  const { point, part } = hit
  const pos = project(point)
  const pads = !point.component ? (nets.get(point.net)?.filter((p) => p.side === point.side) ?? []) : []
  const path =
    tracks && !point.component
      ? board.tracks
          .filter((t) => t.net === point.net && t.side === point.side)
          .slice(0, 3500)
          .map((t) => {
            const a = project({ ...point, x: t.x1, y: t.y1 }),
              b = project({ ...point, x: t.x2, y: t.y2 })
            return 'M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y
          })
          .join('')
      : ''
  return (
    <div className="overlay hoverNet">
      <svg width="100%" height="100%">
        {path && <path d={path} stroke="#5de5ff" strokeWidth={2.5} fill="none" />}
        <polygon points={outline(part, project)} stroke="#80eaff" fill="#68e6ff30" />
        {pads.slice(0, 600).map((p, i) => {
          const q = project(p)
          return <circle key={i} cx={q.x} cy={q.y} r="4.2" fill="#69eaff" stroke="#0c617d" />
        })}
      </svg>
      <div
        className="hoverTip"
        style={{
          left: Math.max(90, Math.min(w - 90, pos.x)),
          top: Math.max(32, Math.min(h - 35, pos.y > 114 ? pos.y - 46 : pos.y + 50)),
        }}
      >
        <b>{pointName(point)}</b>
        <span>
          {part.module}
          {pads.length > 1 ? ' · ' + pads.length + ' 处' : ''}
        </span>
      </div>
    </div>
  )
}
export function LayerPicker({
  layers,
  change,
  model,
  show,
  showModel,
  open,
}: {
  layers: BoardLayers
  change: (l: BoardLayers) => void
  model: boolean
  show: boolean
  showModel: () => void
  open: () => void
}) {
  const [menu, toggle] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const row = (label: string, value: boolean, click: () => void) => (
    <button type="button" key={label} role="switch" aria-checked={value} onClick={click}>
      {label}
      {value ? <Eye size={15} /> : <EyeOff size={15} />}
    </button>
  )
  return (
    <div
      className="layerMenu"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          toggle(false)
          anchor.current?.focus()
        }
      }}
    >
      <button title="图层" aria-label="图层" ref={anchor} aria-expanded={menu} onClick={() => toggle(!menu)}>
        <SlidersHorizontal size={17} />
      </button>
      {menu && (
        <div className="layerList">
          {(['silk', 'parts', 'tracks'] as const).map((k) =>
            row({ silk: '丝印', parts: '器件', tracks: '走线' }[k], layers[k], () =>
              change({ ...layers, [k]: !layers[k] })
            )
          )}
          {model && row('结构模型', show, showModel)}
          <button
            onClick={() => {
              toggle(false)
              open()
            }}
          >
            机械结构
            <Box size={16} />
          </button>
        </div>
      )}
    </div>
  )
}
