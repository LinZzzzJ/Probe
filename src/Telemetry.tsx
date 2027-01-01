import { useState } from 'react'
import { History } from 'lucide-react'
import type { Rack } from './bench'
import type { Job, StationRow } from './benchPlan'
import { streams, summarizeReadings } from './telemetry'
import './telemetry.css'
const fmt = (v: number) => String(Number(v.toPrecision(7)))
export function Telemetry({
  plan,
  rows,
  job,
  select,
}: {
  plan: Rack
  rows: StationRow[]
  job: Job
  select: (id: string) => void
}) {
  const [replay, seek] = useState<number>()
  const running = job.status === 'running'
  const entries = job.events.filter((e) => e.event === 'complete')
  const point = replay === undefined ? undefined : entries[replay - 1]
  const tracks = streams(plan, rows, job, point ? job.events.indexOf(point) + 1 : undefined)
  return (
    <section className="telemetry">
      <div className="between">
        <small>
          {running ? '实时读数' : point ? '回放 · 第 ' + (point.index + 1) + ' 步' : '本轮读数'}　·　
          {job.mode === 'live' ? '实机' : '合成'}　·　按完成时间
        </small>
        {!running && entries.length > 1 && (
          <button className="link" onClick={() => seek(point ? undefined : 1)}>
            <History size={14} />
            {point ? '退出回放' : '读数回放'}
          </button>
        )}
      </div>
      {point && (
        <input
          type="range"
          aria-label="回放位置"
          min={1}
          max={entries.length}
          value={replay}
          onChange={(e) => seek(+e.target.value)}
        />
      )}
      <div className="telemetryCards">
        {tracks.map((t) => {
          const s = plan.steps[t.index],
            v = t.samples.at(-1),
            stats = summarizeReadings(t.samples.map((x) => x.value)),
            ch = s.params.channel
          return (
            <button
              key={s.id}
              className={'readingCard ' + (t.limit ? 'failed' : '')}
              onClick={() => select(s.id)}
            >
              <span>
                {plan.slots.find((a) => a.id === s.slot)?.name || t.row.model}
                {ch ? ' · CH' + String(ch) : ''}
              </span>
              <small>{t.row.label}</small>
              <b>
                {t.active ? '读取中…' : v ? fmt(v.value) : '无数值'} <small>{t.row.unit}</small>
              </b>
              {stats && t.samples.length > 1 && (
                <>
                  <svg viewBox="0 0 160 38" aria-label="采样顺序趋势">
                    <polyline stroke="currentColor" strokeWidth={2} fill="none" points={stats.coords} />
                  </svg>
                  <small>
                    均值 {fmt(stats.mean)} · 标准差 {fmt(stats.sd!)}{' '}
                  </small>
                  <small>
                    最小 {fmt(stats.low)} · 最大 {fmt(stats.high)}
                  </small>
                </>
              )}
              <small>
                {t.limit ? '触发停止 · ' : ''}
                {v ? new Date(v.at).toLocaleTimeString() + ' · ' + t.samples.length + ' 次' : '等待返回'}
              </small>
            </button>
          )
        })}
      </div>
    </section>
  )
}
