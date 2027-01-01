import { useEffect, useRef, useState } from 'react'
import { artwork } from './artwork'
import type { Board, Step } from './model'
import { ZoomIn, ZoomOut } from 'lucide-react'
export function PilotBoard({ board, s }: { board: Board; s: Step }) {
  const [flip, show] = useState(false),
    [zoom, focus] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const side = flip && s.ground ? s.ground.side : s.point.side
  const rev = side === 'bottom',
    pin = flip && s.ground ? s.ground : s.point
  useEffect(() => {
    const { canvas } = artwork(board, side)
    const h = host.current!
    canvas.style.transform = rev ? 'scaleX(-1)' : ''
    h.replaceChildren(canvas)
    return () => h.replaceChildren()
  }, [board, side])
  const x = (v: number) => 100 * (rev ? 1 - v / board.width : v / board.width),
    y = (v: number) => (100 * v) / board.height
  return (
    <div className="pilotBoard">
      <div className="pMapBar">
        <small>
          {rev ? '背面 · 水平镜像' : '正面'}　{board.width.toFixed(1)} × {board.height.toFixed(1)} mm
        </small>
        <div className="flowBar">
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
            aspectRatio: board.width / board.height,
            width: 'min(85cqw, ' + (79 * board.width) / board.height + 'cqh)',
            transformOrigin: x(pin.x) + '% ' + y(pin.y) + '%',
            transform: zoom ? 'scale(2.2)' : '',
          }}
        >
          <div ref={host} className="pSkin" />
          {[s.point, s.ground].map((a, i) =>
            a && side === a.side ? (
              <span
                key={i}
                style={{
                  left: x(a.x) + '%',
                  top: y(a.y) + '%',
                  transform: 'translate(-50%,-50%) scale(' + (zoom ? 1 / 2.2 : 1) + ')',
                }}
                className={'pMarker ' + (i ? 'pRef' : '')}
              >
                <b style={{ top: y(a.y) < 20 ? 25 : -35 }}>{a.ref}</b>
              </span>
            ) : null
          )}
        </div>
      </div>
    </div>
  )
}
