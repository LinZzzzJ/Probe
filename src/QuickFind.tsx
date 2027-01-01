import { useState, useRef, useMemo, useEffect } from 'react'
import { Activity, ArrowUpRight, Cpu, Search, Crosshair, CornerDownLeft } from 'lucide-react'
import { type Board, type Point, type Step } from './model'
import { buildIndex, findMatches, type Destination } from './search'
import './search.css'

const icons = { step: Activity, part: Cpu, pad: Crosshair, command: ArrowUpRight }
const names = { step: '步骤', part: '器件', pad: '焊盘', command: '操作' }
export function QuickFind({
  board,
  steps,
  pins,
  choose,
}: {
  board: Board
  steps: Step[]
  pins: Point[]
  choose: (v: Destination) => void
}) {
  const [q, change] = useState(''),
    [cursor, set] = useState(0)
  const active = useRef<HTMLDivElement>(null)
  const index = useMemo(() => buildIndex(board, steps, pins), [board, steps, pins])
  const rows = useMemo(() => findMatches(index, q), [index, q])
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [cursor, rows])
  return (
    <div className="quickFind">
      <div className="query">
        <Search size={20} />
        <input
          type="text"
          role="combobox"
          autoComplete="off"
          autoFocus
          aria-label="快速查找"
          aria-controls="matches"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={rows[cursor] ? 'match-' + cursor : undefined}
          placeholder="搜索位号、网络、步骤或操作"
          value={q}
          maxLength={128}
          onChange={(e) => {
            change(e.target.value)
            set(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !rows.length) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              set((cursor + rows.length + (e.key === 'ArrowDown' ? 1 : -1)) % rows.length)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (!e.repeat && rows[cursor]) choose(rows[cursor].target)
            }
          }}
        />
      </div>
      <div className="matches" id="matches" role="listbox" aria-label="查找结果">
        {rows.map(({ title, note, target }, i) => {
          const Icon = icons[target.kind]
          return (
            <div
              key={i}
              id={'match-' + i}
              role="option"
              aria-selected={i === cursor}
              ref={i === cursor ? active : null}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' && i !== cursor) set(i)
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(target)}
            >
              <Icon size={17} />
              <b>{title}</b>
              <span>{note}</span>
              <small>{names[target.kind]}</small>
            </div>
          )
        })}
      </div>
      {!rows.length && <p role="status">未找到匹配项</p>}
      <div className="findTips">
        <span>
          {q.trim() ? (rows.length === 40 ? '前 40 项 · 可继续输入' : rows.length + ' 项结果') : '常用操作'}
        </span>
        <span>↑ ↓ 选择</span>
        <span>
          <CornerDownLeft size={12} /> 打开
        </span>
        <span>Esc 关闭</span>
      </div>
    </div>
  )
}
