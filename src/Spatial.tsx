import { useEffect, useState, useSyncExternalStore } from 'react'
import { Box } from 'lucide-react'
import { artwork } from './artwork'
import { isDark, subscribe } from './appearance'
import { stepTitle } from './labels'
import { judge, sources, type Board, type Mode, type Step } from './model'
import { numberLabel, position, readingScale, scaledLimits } from './instrument'

const desktop = window as Window & {
  probeSpatial?: boolean
  chrome?: { webview?: EventTarget & { postMessage: (value: string) => void } }
}
const link = desktop.probeSpatial && desktop.chrome?.webview

function face(board: Board, side: 'top' | 'bottom') {
  const { canvas, solids } = artwork(board, side)
  const preview = document.createElement('canvas')
  const ratio = Math.min(1, 1800 / Math.max(canvas.width, canvas.height))
  preview.width = Math.max(1, Math.round(canvas.width * ratio))
  preview.height = Math.max(1, Math.round(canvas.height * ratio))
  preview.getContext('2d')!.drawImage(canvas, 0, 0, preview.width, preview.height)
  return { url: preview.toDataURL(), solids: solids.slice(0, 6000) }
}

type Props = {
  board: Board
  steps: Step[]
  current: number
  value?: number
  mode: Mode
  blocked: boolean
  open: (target: 'pilot' | 'bench' | 'report' | 'sequence' | 'explore') => void
  go: (index: number) => void
  notify: (s: string) => void
}

export function Spatial({ board, steps, current, value, mode, blocked, go, open, notify }: Props) {
  const [active, set] = useState(false)
  const dark = useSyncExternalStore(subscribe, isDark)
  const step = steps[current]
  useEffect(() => {
    if (!link || !active) return
    function message(e: Event) {
      const data = (e as MessageEvent).data
      if (typeof data !== 'string') return
      if (data === 'closed' || data === 'failed') {
        set(false)
        if (data === 'failed') notify('空间视图不可用，仍可使用工作台。')
      } else if (
        !blocked &&
        (data === 'pilot' ||
          data === 'bench' ||
          data === 'report' ||
          data === 'sequence' ||
          data === 'explore')
      ) {
        open(data)
      } else if (!blocked && /^step:\d+$/.test(data)) {
        go(Number(data.slice(5)))
      }
    }
    link.addEventListener('message', message)
    return () => link.removeEventListener('message', message)
  }, [active, go, open, blocked, notify])
  useEffect(() => {
    if (!link || !active) return
    if (!board.width || !board.height) {
      set(false)
      return
    }
    try {
      link.postMessage(
        'space:open:' +
          JSON.stringify({
            w: board.width,
            h: board.height,
            name: board.name,
            top: face(board, 'top'),
            bottom: face(board, 'bottom'),
          })
      )
    } catch {
      set(false)
      notify('无法绘制空间预览。')
    }
    return () => link.postMessage('space:close')
  }, [active, board, notify])
  useEffect(() => {
    if (!link || !active) return
    link.postMessage(
      'space:data:' +
        JSON.stringify({
          steps: steps.map(stepTitle),
          reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
          solid: matchMedia(
            '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)'
          ).matches,
        })
    )
  }, [active, board, steps])
  useEffect(() => {
    if (!link || !active) return
    const manual = mode === 'manual'
    const scale = step && readingScale(step, manual, value)
    link.postMessage(
      'space:data:' +
        JSON.stringify({
          dark,
          current,
          blocked,
          mode: sources[mode],
          point: step?.point ?? null,
          ground: step?.ground ?? null,
          unit: scale?.unit ?? '',
          reading: scale && value !== undefined ? numberLabel(value, scale.scale, mode === 'demo') : '',
          range: step ? scaledLimits(step, manual, value) : '',
          position: step?.range && value !== undefined ? position(value, step.range) : null,
          verdict: step && value !== undefined ? judge(step, value) : '',
        })
    )
  }, [active, board, current, step, value, mode, dark, blocked])
  if (!link || !board.width || !board.height) return null
  return (
    <button
      className="spatialToggle"
      aria-pressed={active}
      title={active ? '关闭空间视图' : '打开空间视图'}
      aria-label="空间视图"
      onClick={() => set((v) => !v)}
    >
      <Box size={17} />
      <span>空间</span>
    </button>
  )
}
