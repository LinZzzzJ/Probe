import { useState, useMemo } from 'react'
import { graph, connect, rail, upstream, type Link } from './topology'
import { componentLocation, type Point } from './model'
import type { StudioProps } from './Studio'
import { ArrowRight, Check, Plus, X } from 'lucide-react'
import './topology.css'
export function Topology({
  p,
  update,
  locate,
}: {
  p: StudioProps['p']
  update: StudioProps['update']
  locate: (pt: Point) => void
}) {
  const g = useMemo(() => graph(p.board, p.bom, p.links), [p.board, p.bom, p.links])
  const components = p.board.components.filter((c) => (g.info.get(c.ref)?.length || 0) > 1)
  const [ref, select] = useState(components[0]?.ref || ''),
    [from, source] = useState(''),
    [to, dest] = useState(''),
    [error, fail] = useState('')
  const [net, choose] = useState(p.steps[p.current]?.point.net || g.nets.keys().next().value || '')
  const [mod, group] = useState(g.modules.keys().next().value || '')
  const near = upstream(net, g.links)
  function add(link: Link) {
    try {
      update({ ...p, links: connect(g.links, link, g.info) })
      fail('')
      choose(link.to)
    } catch (e) {
      fail((e as Error).message)
    }
  }
  const options = g.info.get(ref) ?? []
  const nets = [...g.nets.keys()].sort((a, b) => Number(rail(b)) - Number(rail(a)) || a.localeCompare(b))
  return (
    <section className="sheetView">
      <div className="flowBar">
        <b>网络路径</b>
        <select aria-label="目标网络" value={net} onChange={(e) => choose(e.target.value)}>
          {nets.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <div className="powerTree">
        {[...g.links, ...g.candidate].map((l, i) => {
          const certain = i < g.links.length
          const c = p.board.components.find((t) => t.ref === l.ref)
          return (
            <div key={i} className={'pathLine ' + (certain ? 'confirmed' : '')}>
              <button className={net === l.from ? 'chosen' : ''} onClick={() => choose(l.from)}>
                {l.from}
              </button>
              <ArrowRight />
              <button title="定位器件" onClick={() => c && locate(componentLocation(c))}>
                {l.ref}
              </button>
              <ArrowRight />
              <button className={net === l.to ? 'chosen' : ''} onClick={() => choose(l.to)}>
                {l.to}
              </button>
              {certain ? (
                <button
                  title="取消确认"
                  onClick={() => update({ ...p, links: g.links.filter((t) => t !== l) })}
                >
                  <X />
                  已确认
                </button>
              ) : (
                <button title="已核对原理图，确认方向" onClick={() => add(l)}>
                  <Check />
                  确认方向
                </button>
              )}
            </div>
          )
        })}
        {!g.links.length && !g.candidate.length && <small>暂无可推断的电源方向，可手动添加依赖。</small>}
      </div>
      <small>
        候选方向来自器件型号和网络名。核对设计后再确认。{near.length > 0 && '已确认上游 · ' + near.join('、')}
      </small>
      {components.length > 0 && (
        <details>
          <summary>添加依赖</summary>
          <div className="flowBar">
            <select
              aria-label="转换器件"
              value={ref}
              onChange={(e) => {
                select(e.target.value)
                source('')
                dest('')
              }}
            >
              {components.map((c, i) => (
                <option key={i} value={c.ref}>
                  {c.ref}　{c.value}
                </option>
              ))}
            </select>
            {(
              [
                ['输入', from, source],
                ['输出', to, dest],
              ] as const
            ).map(([t, v, fn]) => (
              <select key={t} aria-label={t} value={v} onChange={(e) => fn(e.target.value)}>
                <option value="">{t}</option>
                {options.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            ))}
            <button className="link" disabled={!from || !to} onClick={() => add({ ref, from, to })}>
              <Plus size={16} />
              添加
            </button>
          </div>
        </details>
      )}
      {error && <p className="error">{error}</p>}
      <h3>{net}　·　同网位置</h3>
      <div className="pills">
        {g.nets
          .get(net)
          ?.slice(0, 80)
          .map((a, i) => (
            <button
              key={i}
              title={
                (a.side === 'top' ? '正面' : '背面') + ' · ' + a.x.toFixed(2) + ' / ' + a.y.toFixed(2) + ' mm'
              }
              onClick={() => {
                const c = p.board.components.find((c) => c.ref === a.ref.split('.')[0])
                locate(p.board.demo && c && c.pads.length > 1 ? componentLocation(c) : a)
              }}
            >
              {a.ref}
            </button>
          ))}
      </div>
      <h3>功能模块</h3>
      <div className="pills">
        {[...g.modules].map(([n, a]) => (
          <button className={mod === n ? 'chosen' : ''} key={n} onClick={() => group(n)}>
            {n}　{a.length}
          </button>
        ))}
      </div>
      <div className="rows">
        {g.modules
          .get(mod)
          ?.slice(0, 180)
          .map((c, i) => (
            <button key={i} className="row" onClick={() => locate(componentLocation(c))}>
              <b>{c.ref}</b>
              <span className="grow">{c.value}</span>
              <small>{g.info.get(c.ref)?.length} 个网络</small>
            </button>
          ))}
      </div>
    </section>
  )
}
