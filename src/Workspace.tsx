import { memo, useState, useRef, useMemo, useSyncExternalStore, useLayoutEffect, useEffect } from 'react'
import {
  Crosshair,
  Scan,
  Minus,
  Plus,
  RotateCcw,
  Layers,
  FlipHorizontal2,
  Maximize,
  Minimize,
  ChevronDown,
} from 'lucide-react'
import { isDark, subscribe } from './appearance'
import type { Group } from 'three'
import { defaultLayers } from './artwork'
import { inspectBoard, type Hit } from './inspection'
import { BoardHover, LayerPicker } from './BoardOverlay'
import './board.css'
import { orientation, defaultView, engine, detailView, type View } from './renderer'
import { type Board, type Point, type Step, pointName, allPoints, componentLocation } from './model'
import { obstruction } from './mechanical'

type Props = {
  board: Board
  step?: Step
  shell?: Group
  onShell: () => void
  onPick: (point: Point) => void
  focus: boolean
  toggle: () => void
  find?: Point
}
type Marker = Point & { u: number; v: number; kind: 'sense' | 'ref' | 'find' }
function Network({ board, target, pick }: { board: Board; target?: Point; pick: (p: Point) => void }) {
  const [term, setTerm] = useState('')
  const q = term.toLowerCase()
  const parts = useMemo(
    () => new Map(board.components.filter((c) => c.schematic).map((c) => [c.ref, c])),
    [board]
  )
  const refs = board.schematic.refs.filter((c) =>
    (c.ref + ' ' + c.value + ' ' + c.sheet).toLowerCase().includes(q)
  )
  const net = !target?.component ? target?.net : undefined
  const matched = useMemo(() => (net ? allPoints(board).filter((p) => p.net === net) : []), [board, net])
  return (
    <div className="network">
      <h3>{net ? '网络连接 · ' + net : '原理图位号'}</h3>
      {net && (
        <div className="wiremap">
          {matched.slice(0, 240).map((p, i) => (
            <button key={i} onClick={() => pick(p)}>
              <span>{p.ref}</span>
              {p.side === 'top' ? '正面' : '背面'}
            </button>
          ))}
        </div>
      )}
      <p>
        {board.schematic.matched} 个位号与 PCB 匹配
        {net && ' · ' + matched.length + ' 个焊盘' + (matched.length > 240 ? '（显示前 240 个）' : '')}
      </p>
      {board.schematic.refs.length > 0 ? (
        <>
          <input placeholder="搜索位号、器件或图页" value={term} onChange={(e) => setTerm(e.target.value)} />
          <div className="rows">
            {refs.slice(0, 240).map((c, i) => {
              const cp = parts.get(c.ref)
              return (
                <button
                  className="row"
                  key={i}
                  disabled={!cp}
                  onClick={() => cp && pick(componentLocation(cp))}
                >
                  <b>{c.ref}</b>
                  <span>{c.value}</span>
                  <small>{c.sheet}</small>
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <p>没有可关联的原理图，请将原理图与 PCB 一同导入。</p>
      )}
    </div>
  )
}

const changeZoom = (v: View, z: number) => ({ ...v, zoom: Math.max(0.3, Math.min(z, 8)) })
export const Workspace = memo(function Workspace({
  board,
  step,
  shell,
  onShell,
  onPick,
  focus,
  toggle,
  find,
}: Props) {
  const index = useMemo(() => inspectBoard(board), [board])
  const [hover, highlight] = useState<Hit>()
  const [layers, change] = useState(defaultLayers)
  const [showShell, show] = useState(true)
  const [detail, magnify] = useState(false)
  const frame = useRef(0)
  const [pose, turn] = useState<ReturnType<typeof orientation>>()
  const cancel = () => {
    cancelAnimationFrame(frame.current)
    turn(undefined)
  }
  function rotate(next: View) {
    cancel()
    set(next)
    if (flatOnly || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const from = pose ?? orientation(view),
      to = orientation(next)
    if (from.x === to.x && from.y === to.y && from.z === to.z) return
    turn(from)
    const begin = performance.now()
    const animate = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin) / 440))
      const ease = t * t * (3 - 2 * t)
      const mix = (a: number, b: number) => a + (b - a) * ease
      if (t === 1) {
        turn(undefined)
        return
      }
      turn({ x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z) })
      frame.current = requestAnimationFrame(animate)
    }
    frame.current = requestAnimationFrame(animate)
  }
  const dark = useSyncExternalStore(subscribe, isDark)
  const area = useRef<HTMLDivElement>(null),
    scene = useRef<ReturnType<typeof engine> | null>(null)
  const [view, set] = useState<View>(defaultView()),
    [flatOnly, fallback] = useState(false),
    [net, setNet] = useState(false)
  const [marks, setMarks] = useState<Marker[]>([]),
    [size, resize] = useState([0, 0]),
    [issue, setIssue] = useState('')
  const [blocked, warn] = useState<string[]>([])
  const drag = useRef<{ x: number; y: number; v: View; pan: boolean } | null>(null)
  const canRender = board.width > 0 && board.height > 0
  useLayoutEffect(() => {
    const el = area.current!
    if (!canRender) return
    let instance: ReturnType<typeof engine>
    try {
      instance = engine(el, board)
      scene.current = instance
      fallback(instance.flatOnly)
      setIssue('')
    } catch {
      setIssue('无法绘制此板卡，请检查板框或显卡支持。')
      return
    }
    const observer = new ResizeObserver(() => resize([el.clientWidth, el.clientHeight]))
    observer.observe(el)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      cancel()
      highlight(undefined)
      set((s) => changeZoom(s, s.zoom * (e.deltaY > 0 ? 0.9 : 1.11)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', wheel)
      observer.disconnect()
      instance.close()
      scene.current = null
    }
  }, [board, canRender])
  useLayoutEffect(() => {
    const api = scene.current
    if (!api) return
    api.draw(view, showShell ? shell : undefined, dark, layers, pose)
    const arr: Marker[] = []
    const add = (p: Point | undefined, kind: Marker['kind']) => {
      if (!p || p.side !== view.side) return
      const { x, y } = api.project(p)
      arr.push({ ...p, u: x, v: y, kind })
    }
    if (pose && Math.abs(pose.y - orientation(view).y) > 0.1) {
      // Never display the next face's targets on the back of the board.
      setMarks([])
      highlight(undefined)
      return
    }
    if (find) add(find, 'find')
    else {
      add(step?.point, 'sense')
      add(step?.ground, 'ref')
    }
    setMarks(arr)
    highlight(undefined)
  }, [board, view, size, step, find, shell, dark, layers, showShell, pose])
  useEffect(() => {
    const arr = find ? [find] : [step?.point, step?.ground]
    warn(
      shell
        ? arr.flatMap((p) => {
            if (!p || p.side !== view.side || p.component) return []
            const n = obstruction(shell, p.x - board.width / 2, board.height / 2 - p.y, p.side)
            return n === null ? [] : [p.ref + ' 上方 ' + n.toFixed(1) + ' mm 可能有遮挡']
          })
        : []
    )
  }, [board, view.side, step, find, shell])
  const flat = view.flat || flatOnly
  const flip = () => {
    cancel()
    magnify(false)
    rotate(defaultView(view.side === 'top' ? 'bottom' : 'top', flat))
  }
  useEffect(() => {
    if (shell) {
      show(true)
      setNet(false)
      set((s) => ({ ...s, flat: false }))
    }
  }, [shell])
  const [w, h] = size
  const target = find ?? step?.point
  function slide(to: View) {
    cancel()
    highlight(undefined)
    if (Object.keys(to).every((k) => view[k as keyof View] === to[k as keyof View])) return
    if (view.side !== to.side || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      set(to)
      return
    }
    const begin = performance.now()
    const animate = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin) / 375))
      const k = 1 - (1 - t) ** 3
      const mix = (a: number, b: number) => a + (b - a) * k
      set({
        ...to,
        zoom: mix(view.zoom, to.zoom),
        dx: mix(view.dx, to.dx),
        dy: mix(view.dy, to.dy),
        tilt: mix(view.tilt, to.tilt),
        roll: mix(view.roll, to.roll),
      })
      if (t < 1) frame.current = requestAnimationFrame(animate)
    }
    frame.current = requestAnimationFrame(animate)
  }
  function centerPoint(close: boolean) {
    if (!target || !w || !h) return
    magnify(close)
    slide(close ? detailView(board, target, w, h, flat) : defaultView(target.side, flat))
  }
  useEffect(() => {
    cancel()
    if (find) setNet(false)
    highlight(undefined)
    if (!target) {
      magnify(false)
      set(defaultView())
    } else if (!w || !h) set(defaultView(target.side, flat))
    else centerPoint(!!find)
    return () => cancelAnimationFrame(frame.current)
  }, [target, board])
  useEffect(() => {
    if (detail && target && w && h) {
      cancel()
      set(detailView(board, target, w, h, flat))
    }
  }, [w, h, flat])
  function atPointer(e: React.PointerEvent) {
    if (!scene.current || !area.current) return
    const box = area.current.getBoundingClientRect()
    return index.pick(
      e.clientX - box.left,
      e.clientY - box.top,
      view.side,
      scene.current.project,
      layers.parts
    )
  }
  function pointerUp(e: React.PointerEvent) {
    const d = drag.current
    drag.current = null
    if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
    const hit = atPointer(e)
    if (hit) onPick(hit.point)
  }
  return (
    <section
      className={
        'workspace' + (focus ? ' focused' : '') + (view.zoom > 1.08 || view.dx || view.dy ? ' inspect' : '')
      }
    >
      <div
        ref={area}
        className="scene"
        onContextMenu={(e) => e.preventDefault()}
        onPointerLeave={() => highlight(undefined)}
        onPointerDown={(e) => {
          cancel()
          highlight(undefined)
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, v: view, pan: flat || e.shiftKey || e.button !== 0 }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) {
            if (e.pointerType !== 'touch') {
              const hit = atPointer(e)
              if (hit?.part !== hover?.part || (!hit?.point.component && hit !== hover)) highlight(hit)
            }
            return
          }
          const a = e.clientX - d.x,
            b = e.clientY - d.y
          set(
            d.pan
              ? { ...d.v, dx: d.v.dx + a, dy: d.v.dy + b }
              : {
                  ...d.v,
                  roll: d.v.roll + a * 0.007,
                  tilt: Math.max(-1.35, Math.min(1.35, d.v.tilt + b * 0.007)),
                }
          )
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={pointerUp}
      />
      {issue && <div className="issue">{issue}</div>}
      {canRender && (
        <>
          <button className="face" title="翻转板卡" onClick={flip}>
            <Layers size={16} />
            {view.side === 'top' ? '正面' : '背面'}
            <ChevronDown size={13} />
          </button>
          <div className="segment views" onPointerDown={cancel}>
            <button
              disabled={flatOnly}
              title={flatOnly ? 'WebGL 不可用' : '三维板卡'}
              aria-pressed={!flat && !net}
              className={!flat && !net ? 'chosen' : ''}
              onClick={() => {
                setNet(false)
                rotate({ ...view, flat: false })
              }}
            >
              3D
            </button>
            <button
              aria-pressed={flat && !net}
              className={flat && !net ? 'chosen' : ''}
              onClick={() => {
                setNet(false)
                rotate({ ...view, flat: true })
              }}
            >
              2D
            </button>
            <button aria-pressed={net} className={net ? 'chosen' : ''} onClick={() => setNet(true)}>
              网络图
            </button>
          </div>
          <div className="topTools" onPointerDown={cancel}>
            <LayerPicker
              layers={layers}
              change={change}
              model={!!shell}
              show={showShell && !flat}
              showModel={() => {
                if (flat) set({ ...view, flat: false })
                show(flat || !showShell)
                setNet(false)
              }}
              open={onShell}
            />
            <button
              title={focus ? '退出专注 · Esc' : '专注模式 · F'}
              aria-keyshortcuts="f"
              aria-label={focus ? '退出专注' : '专注模式'}
              onClick={toggle}
            >
              {focus ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
          </div>
        </>
      )}
      {net || !canRender ? (
        <Network board={board} target={target} pick={onPick} />
      ) : (
        <>
          {hover && scene.current && (
            <BoardHover
              hit={hover}
              board={board}
              project={scene.current.project}
              nets={index.nets}
              w={w}
              h={h}
              tracks={layers.tracks}
            />
          )}
          {marks.map((m) => {
            const top = m.kind !== 'ref',
              x = m.u,
              y = m.v,
              sz = Math.max(10, Math.min(16, w / 53))
            if (x < 0 || y < 0 || x > w || y > h) return null
            const labelX = Math.max(74, Math.min(w - 74, x + (top ? -1 : 1) * Math.min(74, w * 0.098)))
            const labelY = top
              ? Math.max(
                  98,
                  Math.min(y - 48, h * 0.5 - board.height * (scene.current?.scale() || 0) * 0.52 - 36)
                )
              : Math.min(
                  h - 96,
                  Math.max(y + 48, h * 0.5 + board.height * (scene.current?.scale() || 0) * 0.5 + 32)
                )
            const color = m.kind === 'find' ? 'var(--blue)' : top ? 'var(--positive)' : 'var(--negative)'
            return (
              <div key={m.kind + m.ref + (step?.id ?? '')} className="overlay" style={{ color }}>
                <svg width="100%" height="100%">
                  <path
                    d={`M${x} ${y} L${x} ${labelY + (y - labelY) * 0.34} L${labelX} ${labelY}`}
                    fill="none"
                    stroke={color}
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </svg>
                <button
                  className={'mark ' + m.kind}
                  aria-label={pointName(m)}
                  title={pointName(m)}
                  onClick={() => onPick(m)}
                  style={{ left: x, top: y, width: sz * 1.7, height: sz * 1.7 }}
                >
                  <i />
                </button>
                <button className="tag" style={{ left: labelX, top: labelY }} onClick={() => onPick(m)}>
                  <i />
                  <strong>{m.ref}</strong>
                  {m.net !== m.ref && <span>{m.net}</span>}
                </button>
              </div>
            )
          })}
          <div className="warnings">
            {blocked.map((t) => (
              <button key={t} onClick={onShell}>
                {t}
              </button>
            ))}
            {(!marks.length || marks.every((m) => m.u < 0 || m.u > w || m.v < 0 || m.v > h)) && step && (
              <button onClick={() => centerPoint(true)}>定位测点</button>
            )}
            {flatOnly && <small>WebGL 不可用 · 平面视图</small>}
          </div>
          <div className="tools" onPointerDown={cancel}>
            {target && (
              <button
                title="测点特写"
                aria-label="测点特写"
                aria-pressed={detail}
                onClick={() => centerPoint(!detail)}
              >
                <Crosshair />
              </button>
            )}
            <button title="缩小" aria-label="缩小" onClick={() => set(changeZoom(view, view.zoom / 1.2))}>
              <Minus />
            </button>
            <button
              className="ratio"
              title="重置缩放"
              onClick={() => {
                magnify(false)
                set({ ...view, zoom: 1, dx: 0, dy: 0 })
              }}
            >
              {Math.round(view.zoom * 100)}%
            </button>
            <button title="放大" aria-label="放大" onClick={() => set(changeZoom(view, view.zoom * 1.2))}>
              <Plus />
            </button>
            <em />
            <button
              onClick={() => {
                magnify(false)
                set(defaultView(view.side, flat))
              }}
              title="适应窗口"
            >
              <Scan />
            </button>
            <button title="翻转板卡" aria-label="翻转板卡" onClick={flip}>
              <FlipHorizontal2 />
            </button>
            <button
              onClick={() => {
                magnify(false)
                set(defaultView(target?.side || 'top', flat))
              }}
              title="重置视角"
            >
              <RotateCcw />
            </button>
          </div>
          <div className="axis" title="拖动旋转，Shift + 拖动平移，滚轮缩放">
            <svg viewBox="0 0 66 66">
              <g fill="none" strokeWidth="2.2" strokeLinecap="round">
                <path stroke="#4287ff" d="M25 37V14" />
                <path stroke="#4ab78b" d="M25 37L10 49" />
                <path stroke="#e97370" d="M25 37L48 42" />
              </g>
              <circle cx="25" cy="37" r="3" fill="#83909e" />
              <text x="22" y="10" fill="#4087fb">
                Z
              </text>
              <text x="2" y="58" fill="#39a177">
                Y
              </text>
              <text x="52" y="47" fill="#de5e64">
                X
              </text>
            </svg>
          </div>
        </>
      )}
    </section>
  )
})
