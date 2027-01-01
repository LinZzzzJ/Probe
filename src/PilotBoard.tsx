import { useEffect, useRef, useState } from 'react'
import { artwork } from './artwork'
import type { Board, Step } from './model'
import type { Project } from './storage'
import { register } from './register'
import { Fixture } from './Fixture'
import { ZoomIn, ZoomOut, Camera, Layers, Video } from 'lucide-react'
export function PilotBoard({
  board,
  s,
  photo,
  enabled,
  toggle,
  calibrate,
  busy,
}: {
  board: Board
  s: Step
  photo?: Project['photo']
  enabled: boolean
  toggle: (value: boolean) => void
  calibrate: () => void
  busy: boolean
}) {
  const [image, load] = useState<{ url: string; ratio: number }>(),
    [error, fail] = useState(false)
  useEffect(() => {
    if (!photo || !enabled) return
    const url = URL.createObjectURL(photo.file)
    const img = new Image()
    img.onload = () => load({ url, ratio: img.naturalWidth / img.naturalHeight })
    img.onerror = () => fail(true)
    img.src = url
    return () => {
      img.onload = null
      img.onerror = null
      load(undefined)
      URL.revokeObjectURL(url)
    }
  }, [photo, enabled])
  const [flip, show] = useState(false),
    [zoom, focus] = useState(false)
  const [camera, on] = useState(false)
  useEffect(() => {
    show(false)
    focus(false)
  }, [s.id])
  const host = useRef<HTMLDivElement>(null)
  const side = flip && s.ground ? s.ground.side : s.point.side
  const rev = side === 'bottom',
    pin = flip && s.ground ? s.ground : s.point
  useEffect(() => {
    if (camera) return
    const { canvas } = artwork(board, side)
    const h = host.current!
    canvas.style.transform = rev ? 'scaleX(-1)' : ''
    h.replaceChildren(canvas)
    return () => h.replaceChildren()
  }, [board, side, camera])
  const project = photo && register(photo.corners)
  const overlay = enabled && !rev && project && image && !error
  const ratio = overlay ? image.ratio : board.width / board.height
  const coord = (p: Step['point']) => {
    const a = p.x / board.width,
      b = p.y / board.height
    const pt = overlay ? project(a, b) : { x: rev ? 1 - a : a, y: b }
    return { x: pt.x * 100, y: pt.y * 100 }
  }
  const center = coord(pin)
  if (camera) return <Fixture board={board} s={s} close={() => on(false)} />
  return (
    <div className="pilotBoard">
      <div className="pMapBar">
        <small>
          {error
            ? '照片解码失败'
            : overlay
              ? '照片定位 · 请核对已知点'
              : (rev ? '背面 · 水平镜像' : '正面') +
                '　' +
                board.width.toFixed(1) +
                ' × ' +
                board.height.toFixed(1) +
                ' mm'}
        </small>
        <div className="flowBar">
          {!rev && (
            <button
              title="固定机位实时定位"
              aria-label="固定机位实时定位"
              disabled={busy}
              onClick={() => on(true)}
            >
              <Video size={17} />
            </button>
          )}
          {!rev && (
            <button
              disabled={busy}
              title={overlay ? '返回设计图' : project ? '查看正面照片' : '添加正面照片'}
              aria-label={overlay ? '返回设计图' : project ? '查看正面照片' : '添加正面照片'}
              onClick={() => (project ? toggle(!enabled) : calibrate())}
            >
              {overlay ? <Layers size={17} /> : <Camera size={17} />}
            </button>
          )}
          {s.ground?.side !== s.point.side && s.ground && (
            <button className="link" onClick={() => show(!flip)}>
              {flip ? '信号端' : '参考端'}
            </button>
          )}
          <button aria-label={zoom ? '查看全板' : '放大测点'} onClick={() => focus(!zoom)}>
            {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
          </button>
        </div>
      </div>
      <div className="pMapStage">
        <div
          className="pMapArt"
          style={{
            aspectRatio: ratio,
            width: 'min(85cqw, ' + 79 * ratio + 'cqh)',
            transformOrigin: center.x + '% ' + center.y + '%',
            transform: zoom ? 'scale(2.2)' : '',
          }}
        >
          <div ref={host} className="pSkin" style={{ display: overlay ? 'none' : undefined }} />
          {overlay && <img className="pSkin" alt="已校准的板卡正面" src={image.url} />}
          {[s.point, s.ground].map((a, i) =>
            a && side === a.side ? (
              <span
                key={i}
                style={{
                  left: coord(a).x + '%',
                  top: coord(a).y + '%',
                  transform: 'translate(-50%,-50%) scale(' + (zoom ? 1 / 2.2 : 1) + ')',
                }}
                className={'pMarker ' + (i ? 'pRef' : '')}
              >
                <b style={{ top: coord(a).y < 20 ? 25 : -35 }}>{a.ref}</b>
              </span>
            ) : null
          )}
        </div>
      </div>
    </div>
  )
}
