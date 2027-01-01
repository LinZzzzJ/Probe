import { useEffect, useRef, useState } from 'react'
import { api, type ApiConfig, type Board, type XY } from './model'
import { presets, profileId, caption } from './profiles'
import { register } from './register'
import type { Study } from './reasoning'
export function Camera({ choose }: { choose: (f: File) => void }) {
  const view = useRef<HTMLVideoElement>(null)
  const [active, on] = useState(false),
    [err, note] = useState('')
  useEffect(() => {
    if (!active) return
    let alive = true,
      stream: MediaStream | undefined
    const stop = () => stream?.getTracks().forEach((t) => t.stop())
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        })
        if (!alive || !view.current) {
          stop()
          return
        }
        view.current.srcObject = stream
        await view.current.play()
      } catch {
        if (alive) {
          note('无法打开相机，可直接选择本机照片。')
          on(false)
        }
      }
    }
    void start()
    return () => {
      alive = false
      stop()
    }
  }, [active])
  function snap() {
    const v = view.current
    if (!v?.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    c.toBlob(
      (b) => {
        if (b) choose(new File([b], 'capture.jpg', { type: 'image/jpeg' }))
      },
      'image/jpeg',
      0.93
    )
    on(false)
  }
  return (
    <div className="stack">
      {active && (
        <video ref={view} muted playsInline style={{ maxWidth: '100%', maxHeight: '42vh', margin: 'auto' }} />
      )}
      <div className="flowBar">
        <button
          className="link"
          onClick={() => {
            on(!active)
            note('')
          }}
        >
          {active ? '关闭相机' : '用相机拍摄'}
        </button>
        {active && (
          <button className="link" onClick={snap}>
            拍下这一帧
          </button>
        )}
        <small>{err}</small>
      </div>
    </div>
  )
}
async function thumbnail(file: File) {
  const bitmap = await createImageBitmap(file)
  try {
    const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(k * bitmap.width))
    c.height = Math.max(1, Math.round(k * bitmap.height))
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(bitmap, 0, 0, c.width, c.height)
    const data = c.toDataURL('image/jpeg', 0.86).split(',')[1]
    if (!data || data.length > 3500000) throw Error('预览图过大，请另选较小的照片。')
    return data
  } finally {
    bitmap.close()
  }
}
export function Vision({
  board,
  file,
  corners,
  initial,
  locked,
  highlight,
  settings,
}: {
  board: Board
  file: File
  corners: XY[]
  initial: ApiConfig
  locked: (v: boolean) => void
  highlight: (a?: XY) => void
  settings: () => void
}) {
  const [consent, agree] = useState(false),
    [config, model] = useState(initial),
    [study, show] = useState<Study>(),
    [err, fail] = useState(''),
    [busy, wait] = useState(false),
    [q, query] = useState(''),
    [picture, preview] = useState('')
  const f = register(corners)!
  const items = board.components
    .filter((c) => c.side === 'top' && (!q || c.ref.toLowerCase().includes(q.toLowerCase())))
    .slice(0, 60)
    .map((c) => ({ c, pt: f(c.x / board.width, c.y / board.height) }))
    .filter(({ pt }) => pt.x >= 0 && pt.y >= 0 && pt.x <= 1 && pt.y <= 1)
  const evidence = items.map(({ c, pt }, i) => ({
    id: 'E' + (i + 1),
    text: [c.ref, c.value.slice(0, 150), '正面中心 x ' + pt.x.toFixed(4) + ' y ' + pt.y.toFixed(4)].join(
      ' · '
    ),
  }))
  const options = presets(initial)
  async function run() {
    if (!picture || !consent || !evidence.length) return
    fail('')
    show(undefined)
    highlight()
    wait(true)
    locked(true)
    try {
      const r = await api<{ study: Study }>('ai', {
        ...config,
        action: 'review',
        task: 'vision',
        question: '逐项核对可见装配与设计的差异，优先报告需要近拍复核的位置。',
        image: picture,
        consent: true,
        evidence,
      })
      show(r.study)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      agree(false)
      wait(false)
      locked(false)
    }
  }
  return (
    <fieldset disabled={busy} className="stack vision">
      <div className="between">
        <h3>AI 外观检查</h3>
        <button className="link" onClick={settings}>
          配置视觉模型
        </button>
      </div>
      {options.length > 0 && (
        <select
          aria-label="视觉模型"
          value={profileId(config)}
          onChange={(e) => {
            model(options.find((o) => profileId(o) === e.target.value)!)
            agree(false)
            show(undefined)
          }}
        >
          {options.map((o) => (
            <option key={profileId(o)} value={profileId(o)}>
              {caption(o)}
            </option>
          ))}
        </select>
      )}
      <input
        placeholder="按位号筛选，最多 60 个正面器件"
        value={q}
        onChange={(e) => {
          query(e.target.value)
          show(undefined)
          highlight()
          agree(false)
        }}
      />
      <details>
        <summary>拟发送 {items.length} 个器件的位号、型号与位置</summary>
        {evidence.map((t) => (
          <p key={t.id}>
            {t.id}　{t.text}
          </p>
        ))}
      </details>
      {!picture ? (
        <button
          className="secondary"
          onClick={() =>
            thumbnail(file)
              .then(preview)
              .catch((e) => fail(e.message))
          }
        >
          本机生成发送预览
        </button>
      ) : (
        <>
          <img
            src={'data:image/jpeg;base64,' + picture}
            alt="待发送的完整照片预览"
            style={{ maxWidth: '100%', maxHeight: 240, margin: 'auto' }}
          />
          <label className="shareToggle">
            <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} />
            允许本次发送整张预览图和所列器件到 {config.baseUrl || '未配置的模型'}
          </label>
          <button
            className="primary"
            disabled={!config.model || !config.baseUrl || !consent || !items.length}
            onClick={run}
          >
            {busy ? '检查中…' : '发送照片并检查'}
          </button>
        </>
      )}
      {err && <p className="error">{err}</p>}
      {study && (
        <>
          <b>{study.summary}</b>
          {study.claims.map((r, i) => (
            <div className="statPanel" key={i}>
              <b>{r.title}</b>
              <p>{r.why}</p>
              {r.refs.map((id) => {
                const item = items[+id.slice(1) - 1]
                return (
                  item && (
                    <button
                      className="link"
                      key={id}
                      onClick={() => {
                        highlight(item.pt)
                        document.querySelector('.boardPhoto')?.scrollIntoView({ block: 'center' })
                      }}
                    >
                      定位 {item.c.ref}　
                    </button>
                  )
                )
              })}
            </div>
          ))}
          {study.missing.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </>
      )}
      <small>标记对应设计中心。遮挡、镜面反光、未装配选项均可能误判。请通过实物复核。</small>
    </fieldset>
  )
}
