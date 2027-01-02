import { useEffect, useState, useSyncExternalStore } from 'react'
import { Box } from 'lucide-react'
import { artwork } from './artwork'
import { isDark, subscribe, setAppearance, type Appearance } from './appearance'
import { stepTitle } from './labels'
import {
  judge,
  sources,
  type Board,
  type Mode,
  type Step,
  type RecordEntry,
  type DeviceConfig,
  type ApiConfig,
  type DeviceStatus,
} from './model'
import { numberLabel, position, readingScale, scaledLimits, stats } from './instrument'
import { latestByStep } from './workflow'
import { componentLocation } from './model'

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
  open: (
    target:
      | 'pilot'
      | 'bench'
      | 'report'
      | 'sequence'
      | 'explore'
      | 'device'
      | 'preferences'
      | 'details'
      | 'edit'
      | 'wave'
  ) => void
  record: () => void
  inspect: (p: ReturnType<typeof componentLocation>) => void
  saveSequence: (ids: string[]) => void
  deviceConfig: DeviceConfig
  applyDevice: (config: DeviceConfig) => void
  aiConfig: ApiConfig
  nativeAi: { busy: boolean; answer: string; error: string }
  askAi: (question: string, test?: boolean) => void
  applyAiConfig: (config: Partial<ApiConfig>) => void
  exportReport: (kind: 'csv' | 'excel' | 'print', scope: 'round' | 'all') => void
  nativeBench: { busy: boolean; available: boolean; message: string; models: DeviceStatus['models'] }
  refreshBench: () => void
  sequence?: string[]
  history: RecordEntry[]
  allHistory: RecordEntry[]
  go: (index: number) => void
  notify: (s: string) => void
}

export function Spatial({
  board,
  steps,
  current,
  value,
  mode,
  blocked,
  go,
  open,
  record,
  inspect,
  saveSequence,
  deviceConfig,
  applyDevice,
  aiConfig,
  nativeAi,
  askAi,
  applyAiConfig,
  exportReport,
  nativeBench,
  refreshBench,
  sequence,
  history,
  allHistory,
  notify,
}: Props) {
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
      } else if (!blocked && data === 'record') {
        record()
      } else if (!blocked && data === 'wave') {
        open('wave')
      } else if (!blocked && data.startsWith('component:')) {
        const cp = board.components.find((c) => c.ref === data.slice(10))
        if (cp) inspect(componentLocation(cp))
      } else if (!blocked && data.startsWith('sequence:set:')) {
        try {
          saveSequence(JSON.parse(data.slice(13)))
        } catch {
          notify('序列格式无效。')
        }
      } else if (
        !blocked &&
        data.startsWith('device:mode:') &&
        ['demo', 'manual', 'openexp'].includes(data.slice(12))
      ) {
        applyDevice({ ...deviceConfig, mode: data.slice(12) as DeviceConfig['mode'] })
      } else if (!blocked && data.startsWith('device:apply:')) {
        try {
          applyDevice({ ...deviceConfig, mode: 'openexp', resource: data.slice(13).trim() })
        } catch {
          notify('仪器设置未能应用。')
        }
      } else if (!blocked && data.startsWith('ai:ask:')) {
        try {
          askAi(JSON.parse(data.slice(7)))
        } catch {
          notify('提问内容格式无效。')
        }
      } else if (!blocked && data === 'ai:test') {
        askAi('', true)
      } else if (!blocked && data === 'bench:refresh') {
        refreshBench()
      } else if (!blocked && data.startsWith('report:export:')) {
        const [, , kind, scope] = data.split(':')
        if (
          (kind === 'csv' || kind === 'excel' || kind === 'print') &&
          (scope === 'round' || scope === 'all')
        )
          exportReport(kind, scope)
      } else if (!blocked && data.startsWith('ai:config:')) {
        try {
          applyAiConfig(JSON.parse(data.slice(10)))
        } catch {
          notify('模型设置格式无效。')
        }
      } else if (data.startsWith('theme:') && ['light', 'dark', 'auto'].includes(data.slice(6))) {
        setAppearance(data.slice(6) as Appearance)
      } else if (
        !blocked &&
        [
          'pilot',
          'bench',
          'report',
          'sequence',
          'explore',
          'device',
          'preferences',
          'details',
          'edit',
          'wave',
        ].includes(data)
      ) {
        open(
          data as
            | 'pilot'
            | 'bench'
            | 'report'
            | 'sequence'
            | 'explore'
            | 'device'
            | 'preferences'
            | 'details'
            | 'edit'
            | 'wave'
        )
      } else if (!blocked && /^step:\d+$/.test(data)) {
        go(Number(data.slice(5)))
      }
    }
    link.addEventListener('message', message)
    return () => link.removeEventListener('message', message)
  }, [
    active,
    go,
    open,
    record,
    inspect,
    board,
    blocked,
    notify,
    askAi,
    applyAiConfig,
    refreshBench,
    exportReport,
  ])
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
          steps: steps.map((s, index) => ({
            id: s.id,
            index,
            title: stepTitle(s),
            point: s.point.ref,
            net: s.point.net,
            range: scaledLimits(s, false),
            verdict: history.findLast((r) => r.step.id === s.id)?.verdict || '',
          })),
          sequence: sequence?.length ? sequence : steps.map((s) => s.id),
          reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
          solid: matchMedia(
            '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)'
          ).matches,
        })
    )
  }, [active, board, steps, sequence, history, deviceConfig])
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
          minimum: step && value !== undefined ? numberLabel(value, 1) : '',
          canRecord: !blocked && !!step && value !== undefined,
          history: history.filter((r) => r.step.id === step?.id && r.mode === mode).length,
          stats:
            value === undefined
              ? []
              : stats([
                  ...history.filter((r) => r.step.id === step?.id && r.mode === mode).map((r) => r.value),
                  value,
                ]) || [],
          title: step?.title ?? '',
          device: mode === 'openexp' ? 'openEXP' : mode === 'demo' ? '模拟仪表' : '手动输入',
          note: step?.note ?? '',
          fault: step?.troubleshoot ?? '',
          total: steps.length,
          historyCount: history.length,
          instrumentMode: deviceConfig.mode,
          instrumentModel: deviceConfig.model,
          instrumentResource: deviceConfig.resource,
          instrumentChannel: deviceConfig.channel,
          aiProvider: aiConfig.provider,
          aiBase: aiConfig.baseUrl,
          aiModel: aiConfig.model,
          aiBusy: nativeAi.busy,
          aiAnswer: nativeAi.answer,
          aiError: nativeAi.error,
          benchBusy: nativeBench.busy,
          benchAvailable: nativeBench.available,
          benchMessage: nativeBench.message,
          benchModels: nativeBench.models.map((m) => ({
            id: m.id,
            label: m.label,
            kind: m.kind,
            channels: m.channels,
            quantities: m.quantities,
          })),
          name: board.name,
          format: board.format,
          components: board.components.map((c) => ({
            ref: c.ref,
            value: c.value,
            module: c.module,
            side: c.side,
          })),
          records: [...history]
            .reverse()
            .slice(0, 60)
            .map((r) => ({
              title: stepTitle(r.step),
              point: r.step.point.ref,
              value: numberLabel(r.value, 1),
              unit: r.step.quantity === 'resistance' ? 'Ω' : r.step.quantity === 'frequency' ? 'Hz' : 'V',
              verdict: r.verdict,
              mode: sources[r.mode],
              when: new Date(r.when).toLocaleString(),
              index: steps.findIndex((s) => s.id === r.step.id),
            })),
          allRecords: [...allHistory]
            .reverse()
            .slice(0, 100)
            .map((r) => ({
              title: stepTitle(r.step),
              point: r.step.point.ref,
              value: numberLabel(r.value, 1),
              unit: r.step.quantity === 'resistance' ? 'Ω' : r.step.quantity === 'frequency' ? 'Hz' : 'V',
              verdict: r.verdict,
              mode: sources[r.mode],
              when: new Date(r.when).toLocaleString(),
              index: steps.findIndex((s) => s.id === r.step.id),
            })),
          summary: ['通过', '异常', '待确认', '未测'].map((name) => ({
            name,
            count: steps.filter((s) => (latestByStep(history).get(s.id)?.verdict || '未测') === name).length,
          })),
          allSummary: ['通过', '异常', '待确认', '未测'].map((name) => ({
            name,
            count: steps.filter((s) => (latestByStep(allHistory).get(s.id)?.verdict || '未测') === name)
              .length,
          })),
          theme: dark ? 'dark' : 'light',
          allowed: true,
          valid: !!step?.ground,
        })
    )
  }, [
    active,
    board,
    current,
    step,
    value,
    mode,
    dark,
    blocked,
    history,
    allHistory,
    deviceConfig,
    aiConfig,
    nativeAi,
    nativeBench,
  ])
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
