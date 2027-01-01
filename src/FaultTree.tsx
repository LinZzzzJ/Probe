import { useState } from 'react'
import { faults, faultTree } from './faults'
import { type Mode, limits } from './model'
import type { Project } from './storage'
import { stepTitle } from './labels'
import type { Topic } from './reasoning'
export function FaultTree({
  p,
  mode,
  go,
  review,
  link,
}: {
  p: Project
  mode: Mode
  go: (i: number) => void
  review: (t: Topic) => void
  link: () => void
}) {
  const { problems, steps } = faults(p, mode)
  const [i, pick] = useState(problems.find((x) => x.i === p.current)?.i ?? problems[0]?.i)
  const tree = faultTree(p, mode, i)
  if (!tree) return <p>当前来源和任务范围内没有未解决的异常。记录一次异常后，可查看相关假设与下一步。</p>
  const s = steps[i]
  return (
    <div className="stack ledger">
      <div className="between wrap">
        <select aria-label="选择异常" value={i} onChange={(e) => pick(+e.target.value)}>
          {problems.map((r) => (
            <option key={r.i} value={r.i}>
              {r.s.point.ref} · {stepTitle(r.s)}
            </option>
          ))}
        </select>
        <button className="link" onClick={link}>
          核实上下游 →
        </button>
      </div>
      <div className="netCards">
        {tree.hyps.map((h) => (
          <article key={h.title}>
            <div className="between">
              <b>{h.title}</b>
              <small style={{ color: 'var(--blue)' }}>{h.state}</small>
            </div>
            {h.why}
          </article>
        ))}
      </div>
      <h3>下一项验证</h3>
      {tree.candidates.map((c, j) => (
        <button key={j} className="row" onClick={() => go(c.i)}>
          <b>{c.step.point.ref}</b>
          <span className="grow">{c.split}</span>
          <small>{c.ready ? limits(c.step) : '先补充条件'} →</small>
        </button>
      ))}
      {!tree.candidates.length && (
        <p>现有步骤已无法进一步区分。暂停重复测试，请补充资料或请有经验的工程师复核。</p>
      )}
      <small>排序优先核查前置条件与同网替代点。标签反映本次已有证据，工况未标记时需自行确认。</small>
      <details>
        <summary>查看最近相关读数</summary>
        {tree.evidence.map((r) => (
          <p key={r.id}>{r.text}</p>
        ))}
      </details>
      <button
        className="primary"
        onClick={() =>
          review({
            task: 'reason',
            question:
              '请针对 ' + s.point.ref + ' 的异常比较接触、前级和本级三种解释，给出可以推翻它们的观测。',
            extra: tree.evidence,
          })
        }
      >
        用 AI 寻找反例
      </button>
    </div>
  )
}
