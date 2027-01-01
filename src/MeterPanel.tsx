import { useMemo } from 'react'
import { CheckCircle2, CircleHelp, RefreshCw, TriangleAlert } from 'lucide-react'
import { type Step, type DeviceConfig, type RecordEntry, judge, limits, pretty, units } from './model'
import { numberLabel, position, readingScale, recentValues, stats } from './instrument'
import './instrument.css'

function Trend({ values, miniature = false }: { values: number[]; miniature?: boolean }) {
  if (values.length < 2) return <small className="noTrend">记录两次后显示趋势</small>
  const low = Math.min(...values),
    span = Math.max(...values) - low
  const path = values
    .map(
      (v, i) =>
        (i ? 'L' : 'M') + (i * 288) / (values.length - 1) + ' ' + (span ? 42 - ((v - low) / span) * 34 : 25)
    )
    .join('')
  return (
    <div
      title={miniature ? '最近读数趋势 · 纵轴自动缩放' : undefined}
      className={miniature ? 'scopeTrace miniature' : 'scopeTrace'}
    >
      <svg
        viewBox="0 0 288 50"
        preserveAspectRatio="none"
        aria-label={miniature ? '最近读数趋势（纵轴自动缩放）' : '标量读数趋势'}
      >
        {miniature && (
          <>
            <defs>
              <linearGradient id="signalWash" x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".27" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={path + ' L288 50 H0 Z'} fill="url(#signalWash)" />
          </>
        )}
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
      </svg>
      {!miniature && <small>读数趋势 · {values.length} 次</small>}
    </div>
  )
}
type Props = {
  step: Step
  device: DeviceConfig
  history: RecordEntry[]
  signal: number[]
  scope: boolean
  value?: number
  manual: string
  type: (v: string) => void
  read: () => void
  details: () => void
  compact?: boolean
}

export function Instrument({
  step,
  device,
  history,
  signal,
  scope,
  value,
  manual,
  type,
  read,
  details,
  compact,
}: Props) {
  const demo = device.mode === 'demo',
    typing = device.mode === 'manual'
  const { unit, scale } = readingScale(step, typing, value)
  const verdict = value !== undefined ? judge(step, value) : undefined
  const bad = verdict === '异常'
  const recent = useMemo(() => recentValues(history, step, device), [history, step, device])
  const values = demo ? signal : value !== undefined && !typing ? [...recent, value] : recent
  const summary = stats(values)
  const display = value === undefined ? '—' : numberLabel(value, scale, demo)
  return (
    <section
      className={'readout' + (compact ? ' compactMeter' : '') + (bad ? ' overLimit' : '')}
      aria-label="读数"
    >
      <div className="between">
        <span className="readingTitle">
          {demo ? '模拟读数' : typing ? '手动读数' : device.model + (scope ? ' · CH' + device.channel : '')}
        </span>
        {verdict && (
          <span className={'result ' + (bad ? 'bad' : verdict === '待确认' ? 'neutral' : '')}>
            {bad ? (
              <TriangleAlert size={14} />
            ) : verdict === '通过' ? (
              <CheckCircle2 size={14} />
            ) : (
              <CircleHelp size={14} />
            )}
            {verdict}
          </span>
        )}
      </div>
      <div className="value">
        {typing ? (
          <input
            type="number"
            aria-label="手动读数"
            step="any"
            value={manual}
            placeholder="0.000"
            onChange={(e) => type(e.target.value)}
          />
        ) : (
          <strong
            className={display.length > 8 ? 'smaller' : display.length === 8 ? 'smaller precise' : ''}
            title={value === undefined ? '等待读取' : pretty(value) + ' ' + units(step)}
          >
            {display}
          </strong>
        )}
        <span>{unit}</span>
        {device.mode === 'openexp' && value !== undefined && (
          <button className="link" title="重新读取" aria-label="重新读取" onClick={read}>
            <RefreshCw size={16} />
          </button>
        )}
      </div>
      {!compact && (
        <>
          {scope && <Trend values={values} />}
          {!scope && values.length > 1 && <Trend miniature values={values} />}
          <button className="tolerance" title={'判定范围 · ' + limits(step)} onClick={details}>
            {step.range ? (
              <>
                {!scope && (
                  <div className="ruler" aria-hidden="true">
                    <div className="ticks">
                      {Array.from({ length: 41 }, (_, i) => (
                        <i key={i} />
                      ))}
                    </div>
                    <div className="meterRail">
                      {value !== undefined && <i style={{ left: position(value, step.range) + '%' }} />}
                    </div>
                  </div>
                )}
                <span className="limits">
                  <span>
                    {numberLabel(step.range[0], scale)} {unit}
                  </span>
                  <span>
                    {numberLabel(step.range[1], scale)} {unit}
                  </span>
                </span>
              </>
            ) : (
              <span>未设范围 · 仅记录</span>
            )}
          </button>
          {summary && (
            <div
              className="meterStats"
              title={
                (demo ? '模拟序列' : typing ? '已记录' : '同型号、同通道记录与本次读数') +
                ' · ' +
                values.length +
                ' 次 · ' +
                unit
              }
            >
              {['最小', '平均', '最大'].map((label, i) => (
                <div key={label}>
                  <span>{label}</span>
                  <b title={pretty(summary[i]) + ' ' + units(step)}>{numberLabel(summary[i], scale, demo)}</b>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
