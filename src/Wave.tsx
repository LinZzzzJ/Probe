import { spectrum } from './spectrum'
import { useMemo, useState } from 'react'
import { api, pointName } from './model'
import { analyze, parseTrace, envelope, fmt, type Trace } from './signal'
import { download, type Project } from './storage'
import './wave.css'
import { scan, edges, eventText, neighbors, decode } from './events'
import type { Topic } from './reasoning'
function Plot({
  w,
  p,
  review,
  refTrace,
  pin,
}: {
  w: Trace
  p: Project
  review: (t: Topic) => void
  refTrace?: Trace
  pin: (w?: Trace) => void
}) {
  const [lo, low] = useState(''),
    [hi, high] = useState(''),
    [threshold, level] = useState(''),
    [baud, speed] = useState('115200'),
    [assoc, share] = useState(false)
  const event = useMemo(() => (lo && hi && +lo < +hi ? scan(w, +lo, +hi) : undefined), [w, lo, hi])
  const pulses = useMemo(() => edges(w), [w])
  const serial = useMemo(() => {
    try {
      return threshold ? { bytes: decode(w, +baud, +threshold) } : {}
    } catch (e) {
      return { err: (e as Error).message }
    }
  }, [w, threshold, baud])
  const nearby = neighbors(p, w)
  const other = refTrace && refTrace !== w ? analyze(refTrace) : undefined
  const fft = useMemo(() => spectrum(w), [w])
  function analyzeEvents() {
    const extra = [
      ...(fft ? [fft.note + '。仅离散频点，不证明基频或噪声源。'] : []),
      '去均值 RMS ' +
        fmt(pulses.ac) +
        ' V，周期信号中点以上时间占比 ' +
        (pulses.high === undefined ? '未确认' : fmt(pulses.high) + '%'),
      ...(event
        ? [
            '用户设置的观察窗口 ' + lo + ' 至 ' + hi + ' V，共 ' + event.count + ' 段越界',
            ...event.events.slice(0, 10).map((e) => eventText(w, e)),
          ]
        : []),
      ...(cursor.length === 2
        ? ['游标 ' + cursor.map((i) => fmt(w.t[i]) + ' s / ' + fmt(w.v[i]) + ' V').join(' → ')]
        : []),
      ...(assoc ? nearby : []),
      ...(other && refTrace
        ? [
            '非同步参考 ' +
              refTrace.label +
              ' · ' +
              refTrace.when +
              ' · Vpp ' +
              fmt(other.pp) +
              ' V · RMS ' +
              fmt(other.rms) +
              ' V',
          ]
        : []),
    ]
    review({
      task: 'signal',
      question: '复核采样条件、异常位置和跨仪器差异，区分观测窗口与合格范围。',
      extra: extra.map((text, i) => ({ group: '波形统计', id: 'E' + (7000 + i), text: text.slice(0, 800) })),
    })
  }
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
          {event?.events
            .filter((e) => e.end >= start && e.start < end)
            .map((e) => (
              <rect
                key={e.start}
                x={x(Math.max(e.start, start))}
                y="0"
                height="210"
                width={Math.max(2, x(Math.min(end - 1, e.end)) - x(Math.max(e.start, start)))}
                fill="#ff705f44"
              />
            ))}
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
      {fft ? (
        <details className="frequencyPlot">
          <summary>
            频谱　{fft.top ? fmt(fft.peakHz) + ' Hz · ' + fmt(fft.top) + ' Vpk' : '未见交流分量'}
          </summary>
          <svg
            role="img"
            aria-label="单边幅度谱"
            viewBox={'0 0 ' + fft.bars.length + ' 100'}
            preserveAspectRatio="none"
          >
            <path d={fft.path} stroke="currentColor" fill="none" strokeWidth={1} />
          </svg>
          <div className="between">
            <small>0 Hz</small>
            <small>{fmt(fft.nyquist)} Hz</small>
          </div>
          <small>{fft.note}。幅值按窗增益修正，非整周期可能泄漏。最强频点不一定是基频。</small>
        </details>
      ) : (
        <small>频谱需要至少 64 个等间隔采样点</small>
      )}
      <div className="flowBar">
        <b>去均值 RMS　{fmt(pulses.ac)} V</b>
        <span>中点以上时间 {pulses.high === undefined ? '周期未确认' : fmt(pulses.high) + '%'}</span>
        <button className="link" onClick={() => pin(refTrace ? undefined : w)}>
          {refTrace ? '解除参考' : '固定为参考'}
        </button>
      </div>
      {refTrace && (
        <small>
          {other
            ? '非同步对照 · ' +
              refTrace.label +
              ' · ΔVpp ' +
              fmt(a.pp - other.pp) +
              ' V · ΔRMS ' +
              fmt(a.rms - other.rms) +
              ' V'
            : '本窗口内保留参考，导入另一通道或仪器记录后比较。'}
        </small>
      )}
      <div className="flowBar">
        <b>越界标注</b>
        <input
          type="number"
          placeholder="下限 V"
          aria-label="观察下限"
          value={lo}
          onChange={(e) => low(e.target.value)}
        />
        <input
          type="number"
          placeholder="上限 V"
          aria-label="观察上限"
          value={hi}
          onChange={(e) => high(e.target.value)}
        />
        <small>
          {event
            ? event.count + ' 段 · ' + event.out + ' 点'
            : lo && hi
              ? '下限需小于上限'
              : '独立于测试判据'}
        </small>
      </div>
      {event && event.events.length > 0 && (
        <div className="rows">
          {event.events.map((e) => (
            <button
              key={e.start}
              className="row"
              onClick={() => {
                pick([e.start, e.end])
                z(1)
                move(0)
              }}
            >
              {eventText(w, e)} →
            </button>
          ))}
          {event.count > 80 && <small>仅标记前 80 段</small>}
        </div>
      )}
      <details>
        <summary>UART · 8N1 解码</summary>
        <div className="flowBar">
          <label>
            波特率
            <input type="number" value={baud} onChange={(e) => speed(e.target.value)} />
          </label>
          <label>
            判决电平 V<input type="number" value={threshold} onChange={(e) => level(e.target.value)} />
          </label>
        </div>
        <small>
          高电平空闲 · 前 256 帧 · 点击字节查看游标。
          {serial.err || (!serial.bytes?.length && threshold ? '未识别到完整帧' : '')}
        </small>
        <div className="pills">
          {serial.bytes?.map((b) => (
            <button
              key={b.start}
              onClick={() => {
                pick([b.start, b.end])
                z(1)
                move(0)
              }}
            >
              {b.valid ? b.value.toString(16).padStart(2, '0').toUpperCase() : '帧错误'}
            </button>
          ))}
        </div>
      </details>
      {!!nearby.length && (
        <details>
          <summary>同测点仪表记录 · 非同步</summary>
          {nearby.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
          <label className="shareToggle">
            <input type="checkbox" checked={assoc} onChange={() => share(!assoc)} />
            复核时附带这些记录
          </label>
        </details>
      )}
      <button className="secondary" onClick={analyzeEvents}>
        用 AI 复核统计与异常
      </button>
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
  research: (t: Topic) => void
}) {
  const [refTrace, pin] = useState<Trace>()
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
          <fieldset disabled={busy} style={{ display: 'grid', gap: 12, border: 0, padding: 0, minWidth: 0 }}>
            <Plot key={p.trace.when} w={p.trace} p={p} review={research} refTrace={refTrace} pin={pin} />
          </fieldset>
        </>
      )}
    </div>
  )
}
