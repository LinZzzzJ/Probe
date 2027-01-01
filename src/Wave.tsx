import { useMemo, useState } from 'react'
import { api, pointName } from './model'
import { analyze, parseTrace, envelope, fmt, type Trace } from './signal'
import { download, type Project } from './storage'
import './wave.css'
function Plot({ w }: { w: Trace }) {
  const a = useMemo(() => analyze(w), [w])
  const [zoom, z] = useState(1),
    [offset, move] = useState(0),
    [cursor, pick] = useState<number[]>([])
  const length = Math.max(2, Math.ceil(a.n / zoom)),
    start = Math.round((a.n - length) * offset),
    end = start + length
  const x = (i: number) => (800 * (w.t[i] - w.t[start])) / (w.t[end - 1] - w.t[start])
  const y = (i: number) => (a.pp ? 188 - (166 * (w.v[i] - a.min)) / a.pp : 105)
  const path = useMemo(
    () =>
      envelope(w.v, start, end)
        .map((i, j) => (j ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(i).toFixed(2))
        .join(''),
    [w, start, end]
  )
  return (
    <>
      <div className="flowBar">
        <b>{w.label}</b>
        <small>
          {new Date(w.when).toLocaleString()}　{a.n} 点
        </small>
        <button
          className="link"
          onClick={() =>
            download(
              'time_s,voltage_v\r\n' + w.t.map((t, i) => t + ',' + w.v[i]).join('\r\n'),
              'Probe-trace.csv'
            )
          }
        >
          导出原始 CSV
        </button>
      </div>
      <div className="scopeScreen">
        <svg
          viewBox="0 0 800 210"
          preserveAspectRatio="none"
          aria-label="波形图"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect(),
              target = w.t[start] + ((w.t[end - 1] - w.t[start]) * (e.clientX - r.left)) / r.width
            let i = start,
              j = end - 1
            while (i < j) {
              const m = (i + j) >>> 1
              if (w.t[m] < target) i = m + 1
              else j = m
            }
            if (i > start && target - w.t[i - 1] < w.t[i] - target) i--
            pick(cursor.length === 1 ? [cursor[0], i] : [i])
          }}
        >
          <path d={path} fill="none" stroke="#58e4c1" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
          {cursor.map((i, j) => (
            <line key={j} x1={x(i)} x2={x(i)} y1="0" y2="210" stroke="#ffcc76" strokeDasharray="4 3" />
          ))}
        </svg>
        <div className="between">
          <span>{fmt(w.t[start])} s</span>
          <span>{fmt(w.t[end - 1])} s</span>
        </div>
      </div>
      <div className="flowBar">
        {[1, 2, 5, 10, 50].map((n) => (
          <button
            className={zoom === n ? 'link' : ''}
            key={n}
            onClick={() => {
              z(n)
              move(0)
              pick([])
            }}
          >
            {n}×
          </button>
        ))}
        {zoom > 1 && (
          <input
            aria-label="波形平移"
            style={{ flex: 1 }}
            type="range"
            min="0"
            max="1"
            step=".001"
            value={offset}
            onChange={(e) => {
              move(+e.target.value)
              pick([])
            }}
          />
        )}
      </div>
      <small>
        {cursor.length
          ? cursor.map((i, j) => 'AB'[j] + ' ' + fmt(w.v[i]) + ' V @ ' + fmt(w.t[i]) + ' s').join('　')
          : '点选两处采样点，测量时间差和电压差'}
        {cursor.length === 2 &&
          '　Δt ' +
            fmt(w.t[cursor[1]] - w.t[cursor[0]]) +
            ' s　ΔV ' +
            fmt(w.v[cursor[1]] - w.v[cursor[0]]) +
            ' V'}
      </small>
      <div className="waveStats">
        {[
          ['峰峰值', fmt(a.pp) + ' V'],
          ['样本 RMS', fmt(a.rms) + ' V'],
          ['均值', fmt(a.mean) + ' V'],
          ['频率估计', a.frequency ? fmt(a.frequency) + ' Hz' : '周期未确认'],
          ['采样率', a.regular ? fmt(a.rate) + ' Sa/s' : '非等间隔'],
        ].map(([name, v]) => (
          <div key={name}>
            <small>{name}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <small>{w.notes} · 全部样本统计</small>
    </>
  )
}
export function Wave({
  p,
  update,
  locked,
  research,
}: {
  p: Project
  update: (v: Project) => void
  locked: (b: boolean) => void
  research: () => void
}) {
  const [model, m] = useState('MSO54'),
    [channel, ch] = useState(1),
    [resource, r] = useState(''),
    [ok, check] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [mode, switchTo] = useState(false)
  const step = p.steps[p.current]
  async function read(f?: File) {
    wait(true)
    locked(true)
    fail('')
    check(false)
    try {
      let raw: Pick<Trace, 't' | 'v'>,
        label = '',
        notes = ''
      if (f) {
        if (f.size > 16 * 1024 ** 2) throw Error('CSV 上限 16 MiB')
        raw = parseTrace(await f.text())
        label = 'CSV · ' + f.name
        notes = '外部文件 · 采样条件待核对'
      } else {
        if (!ok || !resource) throw Error('请先核对采集条件')
        const d = await api<
          Trace & { model: string; channel: number; scale: number; trigger: string; state: string }
        >('waveform', { model, channel, resource, confirmed: true, wave: true })
        if (d.model !== model || d.channel !== channel) throw Error('通道或型号不符')
        raw = { t: d.t, v: d.v }
        label = model + ' · CH' + channel
        notes = d.state + ' · ' + d.trigger + ' · ' + d.scale + ' V/div'
      }
      analyze(raw)
      update({
        ...p,
        trace: {
          ...raw,
          step: step?.id,
          when: new Date().toISOString(),
          label,
          notes: notes + ' · ' + pointName(step?.point),
        },
      })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
      locked(false)
    }
  }
  return (
    <div className="sheetView">
      <div className="segment full">
        <button disabled={busy} className={!mode ? 'chosen' : ''} onClick={() => switchTo(false)}>
          CSV 文件
        </button>
        <button disabled={busy} className={mode ? 'chosen' : ''} onClick={() => switchTo(true)}>
          openEXP
        </button>
      </div>
      {mode ? (
        <>
          <div className="flowBar">
            <select
              value={model}
              disabled={busy}
              aria-label="示波器"
              onChange={(e) => {
                m(e.target.value)
                check(false)
              }}
            >
              <option>MSO54</option>
              <option>MSO64</option>
            </select>
            <select
              disabled={busy}
              value={channel}
              aria-label="通道"
              onChange={(e) => {
                ch(+e.target.value)
                check(false)
              }}
            >
              {[1, 2, 3, 4].map((i) => (
                <option key={i} value={i}>
                  CH{i}
                </option>
              ))}
            </select>
            <input
              disabled={busy}
              aria-label="VISA 地址"
              style={{ flex: 2, minWidth: 160 }}
              value={resource}
              onChange={(e) => {
                r(e.target.value)
                check(false)
              }}
              placeholder="VISA 资源地址"
            />
          </div>
          <p>
            读取当前缓存，可能是停止前的波形。openEXP
            将清理通信缓冲并配置传输编码、字节宽度及源通道。不会启动新触发。最多 25 万点。
          </p>
          <label className="shareToggle">
            <input disabled={busy} type="checkbox" checked={ok} onChange={(e) => check(e.target.checked)} />
            已核对 {pointName(step?.point)}、接地、量程、探头与通道
          </label>
          <button className="primary" disabled={busy || !resource.trim() || !ok} onClick={() => void read()}>
            {busy ? '读取中…' : '读取一次'}
          </button>
        </>
      ) : (
        <label>
          两列 CSV · 时间（s）、电压（V）
          <input
            type="file"
            accept=".csv,.tsv"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void read(file)
              e.target.value = ''
            }}
          />
        </label>
      )}
      <small>新波形会替换本工程上次采样。需要保留时请先导出。</small>
      {error && <p className="error">{error}</p>}
      {p.trace && (
        <>
          <Plot key={p.trace.when} w={p.trace} />
          <button disabled={busy} className="secondary" onClick={research}>
            用 AI 复核统计摘要
          </button>
        </>
      )}
    </div>
  )
}
