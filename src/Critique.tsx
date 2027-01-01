import { useState } from 'react'
import { api, type ApiConfig } from './model'
import { assigned, presets, caption, profileId } from './profiles'
import type { Study, Investigation } from './reasoning'
export function Critique({
  result,
  config,
  save,
  locked,
  busy,
}: {
  result: Investigation
  config: ApiConfig
  save: (r: Investigation) => void
  locked: (v: boolean) => void
  busy: boolean
}) {
  const profiles = presets(config)
  const [which, select] = useState(
      profileId(assigned('critique', config, profiles.find((v) => caption(v) !== result.model) ?? config))
    ),
    [err, fail] = useState('')
  const reviewer = profiles.find((v) => profileId(v) === which)
  const prior = JSON.stringify(result.study).slice(0, 6000)
  async function verify() {
    if (!reviewer) return
    fail('')
    locked(true)
    try {
      const { study } = await api<{ study: Study }>('ai', {
        ...reviewer,
        action: 'review',
        task: 'critique',
        question: result.question,
        prior,
        evidence: result.evidence.map(({ id, text, group }) => ({ id, text: group + ' · ' + text })),
      })
      save({ ...result, review: { study, model: caption(reviewer), when: new Date().toISOString() } })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      locked(false)
    }
  }
  const other = result.review
  const first = result.study.order[0],
    second = other?.study.order[0]
  return (
    <article>
      <h3>交叉复核</h3>
      {other && (
        <>
          <small>
            {other.model} · {new Date(other.when).toLocaleString()}
          </small>
          {first && second && (
            <b>
              {first === second ? '首测建议一致 · ' + first : '首测建议有分歧 · ' + first + ' / ' + second}
            </b>
          )}
          <p>{other.study.summary}</p>
          {other.study.claims.map((c, i) => (
            <div key={i}>
              <b>{c.title}</b>
              <p>{c.why}</p>
              {c.refs.map((id) => (
                <details key={id}>
                  <summary>复核依据 {id}</summary>
                  <p>{result.evidence.find((e) => e.id === id)?.text}</p>
                </details>
              ))}
            </div>
          ))}
          {other.study.missing.map((x, i) => (
            <p key={i}>待补充 · {x}</p>
          ))}
        </>
      )}
      {!!profiles.length && (
        <details>
          <summary>选择复核模型</summary>
          <select
            aria-label="复核模型"
            disabled={busy}
            value={which}
            onChange={(e) => select(e.target.value)}
          >
            {profiles.map((a) => (
              <option key={profileId(a)} value={profileId(a)}>
                {caption(a)}
              </option>
            ))}
          </select>
          <p>
            将单独发送至 {reviewer?.baseUrl}。
            {reviewer && caption(reviewer) === result.model ? '本次使用同一模型。' : ''}
          </p>
          <details>
            <summary>预览原问题、原依据与模型意见</summary>
            <p>{result.question}</p>
            {result.evidence.map((x) => (
              <p key={x.id}>
                {x.id}　{x.group} · {x.text}
              </p>
            ))}
            <p>{prior}</p>
          </details>
          <button className="primary" disabled={busy || !reviewer} onClick={verify}>
            发送复核
          </button>
          {err && <p className="error">{err}</p>}
        </details>
      )}
    </article>
  )
}
