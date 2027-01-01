import { useEffect, useState, type CSSProperties } from 'react'
import {
  ArrowUpRight,
  FolderPlus,
  Settings2,
  RotateCcw,
  SlidersHorizontal,
  ChevronRight,
  Files,
  Plus,
  Home,
} from 'lucide-react'
import { recent, type Project } from './storage'
import { setAppearance, preference, type Appearance } from './appearance'
import type { Board } from './model'
import './studio.css'
export type StudioPanel =
  'home' | 'preferences' | 'projects' | 'device' | 'settings' | 'explore' | 'report' | 'ai' | 'reset'
export type StudioProps = {
  p: Project
  open: (name: StudioPanel) => void
  load: (p: Project) => Promise<void>
  close: () => void
  update: (next: Project) => void
}
export function readPreference(key: string) {
  try {
    return localStorage.getItem('probe-' + key) || ''
  } catch {
    return ''
  }
}
export function pref(key: string, value: string) {
  try {
    localStorage.setItem('probe-' + key, value)
  } catch {}
}
export function BoardPreview({ board: b }: { board: Board }) {
  const w = b.width || 70,
    h = b.height || 45
  return (
    <div className="miniBoard">
      <svg width="100%" height="100%" viewBox={[-5, -5, w + 10, h + 10].join(' ')} aria-label="板卡预览">
        <rect width={w} height={h} rx={w * 0.04} fill="#125048" stroke="#387f77" strokeWidth={0.6} />
        {b.tracks.slice(0, 400).map((t, i) => (
          <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth={t.width} stroke="#6a9882" />
        ))}
        {b.components.slice(0, 400).map((c, i) => (
          <g key={i}>
            <rect
              transform={'rotate(' + c.rotation + ' ' + c.x + ' ' + c.y + ')'}
              x={c.x - c.w / 2}
              y={c.y - c.h / 2}
              width={c.w}
              height={c.h}
              rx={0.3}
              fill="#1a242e"
              stroke="#9fb8ac"
              strokeWidth={0.15}
            />
            {c.pads.slice(0, 32).map((a, j) => (
              <circle
                key={j}
                cx={a.x}
                cy={a.y}
                r={Math.min(w / 65, Math.max(w / 260, a.w * 0.43))}
                fill="#f5d297"
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  )
}
export function Hub({
  p,
  open,
  load,
  close,
  update,
  locked,
}: StudioProps & { locked: (b: boolean) => void }) {
  const [projects, set] = useState<Project[]>([p]),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [q, query] = useState('')
  useEffect(() => {
    recent()
      .then((rows) => set([p, ...rows.filter((x) => x.id !== p.id)]))
      .catch(() => fail('本机存储不可用'))
  }, [p])
  async function pick(next: Project) {
    if (next.id === p.id) {
      close()
      return
    }
    wait(true)
    locked(true)
    try {
      await load(next)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
      locked(false)
    }
  }
  return (
    <section className="hub">
      <div className="hubHero">
        <div>
          <small>PROBE　/　WORKSPACE</small>
          <h3>{p.board.name}</h3>
          <p>
            {p.board.components.length} 个器件　·　{p.steps.length} 项测试　·　{p.history.length} 条记录
          </p>
          <div className="studioRow">
            <button disabled={busy} className="primary compact" onClick={close}>
              继续调试 <ArrowUpRight size={16} />
            </button>
            <button disabled={busy} className="secondary compact" onClick={() => open('projects')}>
              <FolderPlus size={16} />
              导入工程
            </button>
          </div>
        </div>
        <BoardPreview board={p.board} />
      </div>
      <div className="studioRow">
        <button disabled={busy} onClick={() => open('reset')}>
          <Plus />
          新一轮测试
        </button>
        <button disabled={busy} onClick={() => open('projects')}>
          <Files />
          管理工程
        </button>
        <button disabled={busy} onClick={() => open('preferences')}>
          <Settings2 />
          设置
        </button>
      </div>
      <div className="between">
        <h3>最近使用</h3>
        <input
          className="projectFilter"
          aria-label="查找工程"
          placeholder="查找工程"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
      </div>
      {error && <p className="error">{error}</p>}
      <div className="projectGrid">
        {projects
          .filter((row) => row.board.name.toLowerCase().includes(q.trim().toLowerCase()))
          .map((row) => (
            <button className="projectTile" key={row.id} disabled={busy} onClick={() => pick(row)}>
              <BoardPreview board={row.board} />
              <b>{row.board.name}</b>
              <small>
                {row.id === p.id ? '当前工程' : new Date(row.updated).toLocaleDateString()}　·　
                {row.history.length} 条记录
              </small>
            </button>
          ))}
      </div>
    </section>
  )
}
export function Preferences({ open, reset }: { open: StudioProps['open']; reset: () => void }) {
  const [appearance, theme] = useState(preference),
    [startup, start] = useState(readPreference('start') === 'home')
  return (
    <>
      <h3>外观</h3>
      <div className="segment full">
        {(['auto', 'light', 'dark'] as Appearance[]).map((key, i) => (
          <button
            key={key}
            className={appearance === key ? 'chosen' : ''}
            onClick={() => {
              theme(key)
              setAppearance(key)
            }}
          >
            {['跟随系统', '浅色', '深色'][i]}
          </button>
        ))}
      </div>
      <label className="shareToggle">
        <input
          type="checkbox"
          checked={startup}
          onChange={(e) => {
            start(e.target.checked)
            pref('start', e.target.checked ? 'home' : '')
          }}
        />
        启动时显示工程首页
      </label>
      <div className="rows">
        {(
          [
            ['home', '工程首页', Home],
            ['device', '仪器设置', SlidersHorizontal],
            ['settings', 'AI 模型', Settings2],
          ] as const
        ).map(([name, title, Icon]) => (
          <button key={name} className="row" onClick={() => open(name)}>
            <Icon size={17} />
            <span className="grow">{title}</span>
            <ChevronRight size={15} />
          </button>
        ))}
        <button className="row" onClick={reset}>
          <RotateCcw size={17} />
          恢复默认布局
        </button>
      </div>
      <small>Ctrl K　快速查找　　F　专注模式　　Esc　返回</small>
    </>
  )
}
export function useSizing() {
  const [left, l] = useState(() => +readPreference('listWidth') || 0),
    [right, r] = useState(() => +readPreference('guideWidth') || 0)
  function resize(isLeft: boolean, width: number) {
    const v = width ? Math.max(isLeft ? 174 : 272, Math.min(isLeft ? 314 : 428, width)) : 0
    pref(isLeft ? 'listWidth' : 'guideWidth', String(v))
    if (isLeft) l(v)
    else r(v)
  }
  function grip(isLeft: boolean) {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={isLeft ? '流程宽度' : '测量宽度'}
        tabIndex={0}
        className={'grip ' + (isLeft ? 'leftGrip' : 'rightGrip')}
        title="拖动调整宽度，双击复原"
        onDoubleClick={() => resize(isLeft, 0)}
        onKeyDown={(e) => {
          if (['ArrowLeft', 'ArrowRight'].includes(e.key))
            resize(
              isLeft,
              (e.currentTarget.parentElement?.offsetWidth || 240) +
                (e.key === 'ArrowLeft' ? -12 : 12) * (isLeft ? 1 : -1)
            )
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            resize(isLeft, isLeft ? e.clientX : innerWidth - e.clientX)
        }}
      />
    )
  }
  return {
    style: {
      '--listWidth': left ? left + 'px' : undefined,
      '--guideWidth': right ? right + 'px' : undefined,
    } as CSSProperties,
    grip,
    reset() {
      resize(true, 0)
      resize(false, 0)
    },
  }
}
