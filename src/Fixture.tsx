import { useEffect, useRef, useState } from 'react'
import type { Board, Step, XY } from './model'
import { register } from './register'
import { VideoOff } from 'lucide-react'
// A manually registered stationary view. Frames never leave the video element.
export function Fixture({ board, s, close }: { board: Board; s: Step; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [aspect, size] = useState(0),
    [corners, set] = useState<XY[]>([]),
    [error, note] = useState('')
  useEffect(() => {
    let active = true,
      stream: MediaStream | undefined
    const stop = () => stream?.getTracks().forEach((t) => t.stop())
    const abort = () => {
      active = false
      stop()
      set([])
      size(0)
      note('画面中断，请关闭后重新标定。')
    }
    const hide = () => {
      if (document.hidden) abort()
    }
    async function begin() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        })
        if (!active || !video.current) {
          stop()
          return
        }
        for (const t of stream.getVideoTracks()) t.onended = abort
        video.current.srcObject = stream
        await video.current.play()
      } catch {
        if (active) {
          stop()
          note('无法使用相机，请检查授权或选用照片。')
        }
      }
    }
    document.addEventListener('visibilitychange', hide)
    void begin()
    return () => {
      active = false
      stop()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  const f = register(corners)
  return (
    <div className="pilotBoard">
      <div className="pMapBar">
        <small>
          {error ||
            (f
              ? '固定机位 · 移动后须重新标定'
              : !aspect
                ? '正在打开本机相机'
                : corners.length < 4
                  ? '点选正面板框的' + ['左上角', '右上角', '右下角', '左下角'][corners.length]
                  : '角点无效，请重新标定')}
        </small>
        <div className="flowBar">
          {corners.length > 0 && <button onClick={() => set([])}>重标</button>}
          <button aria-label="关闭实时画面" onClick={close}>
            <VideoOff size={16} />
          </button>
        </div>
      </div>
      <div className="pMapStage">
        <div
          className="pMapArt"
          style={{ aspectRatio: aspect || 1, width: 'min(94cqw, ' + 91 * (aspect || 1) + 'cqh)' }}
        >
          <video
            ref={video}
            className="pSkin"
            muted
            playsInline
            onResize={(e) => {
              const v = e.currentTarget
              if (!v.videoHeight) return
              set([])
              size(v.videoWidth / v.videoHeight)
            }}
            style={{ visibility: aspect && !error ? 'visible' : 'hidden', cursor: f ? 'auto' : 'crosshair' }}
            onClick={(e) => {
              if (!aspect || corners.length >= 4) return
              const r = e.currentTarget.getBoundingClientRect()
              set([...corners, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }])
            }}
          />
          {corners.map((c, i) => (
            <span key={i} className="pCorner" style={{ left: c.x * 100 + '%', top: c.y * 100 + '%' }}>
              {i + 1}
            </span>
          ))}
          {f &&
            [s.point, s.ground].map((a, i) => {
              if (a?.side !== 'top') return null
              const q = f(a.x / board.width, a.y / board.height)
              return (
                <span
                  key={i}
                  className={'pMarker ' + (i ? 'pRef' : '')}
                  style={{ left: q.x * 100 + '%', top: q.y * 100 + '%', transform: 'translate(-50%,-50%)' }}
                >
                  <b style={{ top: q.y < 0.18 ? 25 : -35 }}>{a.ref}</b>
                </span>
              )
            })}
        </div>
      </div>
      <small style={{ padding: '12px 20px' }}>
        仅作定位参考 · 请复核已知点。视频仅在本机显示，离开画面即关闭。
      </small>
    </div>
  )
}
