import { useMemo, useState } from 'react'
import { atlas, netEvidence } from './atlas'
import type { Project } from './storage'
import { componentLocation, type Point, type Mode } from './model'
import type { Topic } from './reasoning'
import { stepTitle } from './labels'
import { ArrowRight, Sparkles } from 'lucide-react'
export function Atlas({
  p,
  mode,
  locate,
  go,
  review,
  topology,
}: {
  p: Project
  mode: Mode
  locate: (pt: Point) => void
  go: (i: number) => void
  review: (t: Topic) => void
  topology: () => void
}) {
  const a = useMemo(() => atlas(p, mode), [p, mode])
  const [ref, select] = useState((a.summary.find((c) => c.role === '数字核心') || a.summary[0])?.c.ref || ''),
    [q, query] = useState(''),
    [role, pick] = useState('')
  const part = a.summary.find((c) => c.c.ref === ref)
  if (!part) return <p>请先导入带焊盘的 PCB。</p>
  const nets = a.nets.filter((n) => part.nets.includes(n.name) && (!role || role === n.role))
  const filtered = a.summary.filter((c) =>
    [c.c.ref, c.model, c.role, ...c.nets].join(' ').toLowerCase().includes(q.trim().toLowerCase())
  )
  return (
    <div className="stack atlas">
      <div className="between wrap">
        <input
          placeholder="搜索位号、型号或网络"
          aria-label="查找器件"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        <button className="link" onClick={topology}>
          供电方向与上游 <ArrowRight size={14} />
        </button>
      </div>
      <div className="atlasGrid">
        <div className="partRail">
          {filtered.slice(0, 180).map(({ c, model, role }, i) => (
            <button
              key={i}
              className={ref === c.ref ? 'selected' : ''}
              onClick={() => {
                select(c.ref)
                pick('')
              }}
            >
              <b>{c.ref}</b>
              <span>
                {model || '未标注'}
                <small>{role}</small>
              </span>
            </button>
          ))}
          {!filtered.length && <small>没有匹配结果</small>}
        </div>
        <div className="stack">
          <div className="between wrap">
            <h2>
              {ref}　{part.model}
            </h2>
            <button className="link" onClick={() => locate(componentLocation(part.c))}>
              在板上定位
            </button>
          </div>
          <small>
            {part.role} · {part.c.schematic ? '原理图已关联' : '图纸待核对'} · {part.c.pads.length} 个焊盘 ·{' '}
            {part.nets.length} 个网络
          </small>
          <div className="pills">
            {['', ...new Set(a.nets.filter((n) => part.nets.includes(n.name)).map((n) => n.role))].map(
              (r) => (
                <button key={r} className={r === role ? 'chosen' : ''} onClick={() => pick(r)}>
                  {r || '全部'}
                </button>
              )
            )}
          </div>
          <div className="netCards">
            {nets.slice(0, 90).map((n) => (
              <article key={n.name}>
                <div className="between">
                  <b>
                    {n.name}　<small>{n.role}</small>
                  </b>
                  <small
                    style={{
                      color:
                        n.status === '异常'
                          ? 'var(--danger)'
                          : n.status === '已测通过'
                            ? 'var(--green)'
                            : undefined,
                    }}
                  >
                    {n.status}
                  </small>
                </div>
                <div className="flowBar">
                  <span>
                    {n.pads
                      .filter((t) => t.ref.split('.')[0] === ref)
                      .map((t) => t.ref)
                      .slice(0, 8)
                      .join('、')}
                  </span>
                  <span>—</span>
                  {n.pads
                    .filter((t) => t.ref.split('.')[0] !== ref)
                    .slice(0, 8)
                    .map((t, i) => (
                      <button
                        key={i}
                        className="link"
                        onClick={() => {
                          select(t.ref.split('.')[0])
                          pick('')
                        }}
                      >
                        {t.ref}
                      </button>
                    ))}
                </div>
                {a.parents(n.name).length > 0 && <small>确认上游 · {a.parents(n.name).join('、')}</small>}
                {n.tests.map((i) => (
                  <button key={i} className="link" onClick={() => go(i)}>
                    测试 {stepTitle(p.steps[i])} →
                  </button>
                ))}
              </article>
            ))}
          </div>
          <button
            className="primary"
            onClick={() =>
              review({
                task: 'netlist',
                question: '解释 ' + ref + ' 的功能、输入输出、启动条件与可用测试点，列出待查证的引脚。',
                extra: netEvidence(a, ref),
              })
            }
          >
            <Sparkles size={16} />
            交给 AI 解读
          </button>
          <small>功能标签来自型号和网络名推断。连线表示同网，方向需在拓扑中单独确认。</small>
        </div>
      </div>
    </div>
  )
}
