import { useEffect, useState } from 'react'
import {
  Search,
  Plus,
  ChevronRight,
  Cable,
  RotateCw,
  LayoutGrid,
  Activity,
  Layers3,
  Settings2,
  Check,
} from 'lucide-react'
import {
  inventory,
  filterBy,
  highlight,
  locationHint,
  newSlot,
  rack,
  rackKey,
  type Catalog,
  type Driver,
  type Rack,
  type Slot,
} from './bench'
import './bench.css'
import { BenchRun } from './BenchRun'
import { append, examplePlan, resultLabel, type Latest, type Preview } from './benchPlan'
import { api } from './model'
import { BenchCheck } from './BenchCheck'
import { BenchFiles } from './BenchFiles'
import { Gauge, FolderOpen, ArrowRight, PlusCircle, FlaskConical, Sparkles } from 'lucide-react'
import { Workflow } from 'lucide-react'

export function Face({ driver: d }: { driver: Driver }) {
  const kind = highlight(d)
  return (
    <svg className={'panelArt ' + kind} viewBox="0 0 174 96" aria-hidden="true">
      <rect x="9" y="79" width="156" height="7" rx="3" fill="#475569" />
      <rect x="2" y="10" width="170" height="72" rx="10" fill="#bdc9d8" />
      <rect x="2" y="8" width="170" height="70" rx="10" fill="#e4eaf0" />
      <rect x="10" y="15" width="102" height="55" rx="5" fill="#132335" />
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={'M' + (17 + 11 * i) + ' 19v47'} stroke="#52657a" opacity=".45" />
      ))}
      {Array.from({ length: 5 }, (_, i) => (
        <path key={i} d={'M14 ' + (22 + 10 * i) + 'h94'} stroke="#52657a" opacity=".45" />
      ))}
      {kind === 'power' ? (
        <>
          {['#ffbd68', '#7be7d4', '#85b8ff'].map((c, i) => (
            <g key={i}>
              <rect x="15" y={19 + i * 16} width="91" height="14" rx="2" fill="#1e3449" />
              <rect x="17" y={21 + i * 16} width="3" height="10" fill={c} rx="1" />
              <text x="23" y={29 + i * 16} fill={c} fontFamily="monospace" fontSize="9">
                {'CH' + (i + 1) + '  −.− V   −.− A'}
              </text>
            </g>
          ))}
        </>
      ) : kind === 'scope' || kind === 'gen' ? (
        <>
          <path
            stroke="#ffdb64"
            strokeWidth="2"
            fill="none"
            d={kind === 'scope' ? 'M14 47h12v-19h24v19h25v-19h24v19h9' : 'M14 43q12 -36 24 0t24 0t24 0t22 0'}
          />
          <path stroke="#63d7ff" strokeWidth="1.6" fill="none" d="M14 58l16 -4 16 4 16 -4 16 4 16 -4 14 4" />
        </>
      ) : (
        <>
          <text x="18" y="45" fill="#8aefc5" fontFamily="monospace" fontSize="19">
            {kind === 'meter' ? '−.−−− V' : 'OPEN'}
          </text>
          <path d="M19 56h46m5 0h24" stroke="#64bfff" strokeWidth="3" />
        </>
      )}
      <circle cx="142" cy="35" r="16" fill="#b8c4d1" />
      <circle cx="142" cy="33" r="14" fill="#fdfefe" />
      <path d="M142 32l5 -10" stroke="#607790" strokeWidth="2" />
      {(kind === 'power'
        ? ['#ffbd68', '#56cbb8', '#76a7f8']
        : kind === 'scope'
          ? ['#f3cf38', '#44bee8', '#ea7bad']
          : ['#ef835b', '#425166', '#4d90e9']
      ).map((color, i) => (
        <circle key={i} cx={124 + i * 17} cy="61" r="5" fill={color} />
      ))}
    </svg>
  )
}
import type { Mentor } from './BenchAI'
type Props = { mentor: Mentor; locked: (b: boolean) => void; settings: () => void; wave: () => void }
export function Bench({ mentor, settings, wave, locked }: Props) {
  const [diagnose, consult] = useState(false)
  const [busy, hold] = useState(false)
  const [blocked, block] = useState(false),
    [verified, sign] = useState('')
  async function interlock(verify = false) {
    try {
      const r = await api<{ blocked: boolean }>('bench', {
        action: 'interlock',
        verified: verify ? verified : undefined,
      })
      block(r.blocked)
      if (verify) {
        sign('')
        note('')
      }
    } catch (e) {
      note((e as Error).message)
    }
  }
  useEffect(() => {
    if (!busy) void interlock()
  }, [busy])
  const [home, start] = useState(true),
    [files, manage] = useState(false),
    [last, finish] = useState<Latest>(),
    [restore, recover] = useState(false),
    [ai, ask] = useState(false)
  const [identity, query] = useState<{ plan: Rack; preview: Preview }>()
  function navigate(dest: 'overview' | 'library' | 'rack' | 'flow' | 'files' | 'ai' | 'result') {
    query(undefined)
    consult(false)
    start(dest === 'overview')
    manage(dest === 'files')
    ask(dest === 'ai')
    recover(dest === 'result')
    run(['flow', 'ai', 'result'].includes(dest))
    if (dest === 'library') browse(true)
    if (dest === 'rack') {
      browse(false)
      if (!slots.some((s) => s.id === selected)) pick(slots[0]?.id || '')
    }
    reset()
  }
  const [flow, run] = useState(false),
    [focusStep, go] = useState('')
  const lock = (b: boolean) => {
    hold(b)
    locked(b)
  }
  const [catalog, load] = useState<Catalog>(),
    [error, note] = useState(''),
    [revision, refresh] = useState(0)
  const [plan, setPlan] = useState(rack)
  const [selected, pick] = useState(plan.slots[0]?.id || ''),
    [model, select] = useState('DM3068'),
    [library, browse] = useState(!plan.slots.length)
  const [q, type] = useState(''),
    [kind, filter] = useState(''),
    [opSearch, find] = useState(''),
    [group, category] = useState('')
  useEffect(() => {
    let live = true
    note('')
    Promise.all([inventory(revision > 0), api<Partial<Latest>>('bench', { action: 'last' })])
      .then(([r, recent]) => {
        if (!live) return
        load(r)
        if (recent.job && recent.rows && recent.plan) {
          finish(recent as Latest)
          if (recent.job.status === 'running') {
            navigate('result')
            lock(true)
          }
        }
      })
      .catch((e) => {
        if (live) note(e.message)
      })
    return () => {
      live = false
    }
  }, [revision])
  function save(next: Rack) {
    try {
      localStorage.setItem(rackKey, JSON.stringify(next))
      setPlan(next)
      note('')
    } catch {
      note('本机存储不足，未保存修改')
    }
  }
  const { slots, steps } = plan,
    devices = catalog?.devices || []
  const shown = devices.filter(
    (d) => (!kind || kind === d.kind) && filterBy(q, d.model, d.kind, d.brand, d.family, d.port)
  )
  const slot = library ? undefined : slots.find((t) => t.id === selected)
  const d = library
    ? shown.find((x) => x.model === model) || shown[0]
    : devices.find((x) => x.model === slot?.model)
  const ops = (d?.ops || []).filter(
    (o) => (!group || o.group === group) && filterBy(opSearch, o.key, o.label, o.unit, o.group)
  )
  function reset() {
    category('')
    find('')
  }
  function focus(s: Slot) {
    start(false)
    manage(false)
    run(false)
    pick(s.id)
    browse(false)
    reset()
  }
  function edit(s: Slot) {
    save({ ...plan, slots: slots.map((a) => (a.id === s.id ? s : a)) })
  }
  function add(d: Driver) {
    const s = newSlot(d, slots)
    save({ ...plan, slots: [...slots, s] })
    focus(s)
  }
  const identification = d?.ops.find((a) => a.key === 'idn' || a.key.endsWith('.identify'))
  async function identify() {
    if (!slot || !identification || !slot.address) return
    const single = append({ slots: [slot], steps: [] }, slot, identification)
    lock(true)
    try {
      const preview = await api<Preview>('bench', { action: 'preview', plan: single, mode: 'live' })
      note('')
      navigate('flow')
      query({ plan: single, preview })
    } catch (e) {
      note((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const dep = catalog?.dependencies
  return (
    <div className="station">
      <fieldset disabled={busy} className="stationBar">
        <div className="stationTabs">
          <button className={home ? 'active' : ''} onClick={() => navigate('overview')}>
            <Gauge size={16} />
            概览
          </button>
          <button
            className={!home && !files && !flow && !library ? 'active' : ''}
            onClick={() => navigate('rack')}
          >
            <Layers3 size={16} />
            我的仪器 <b>{slots.length}</b>
          </button>
          <button
            className={!home && !files && !flow && library ? 'active' : ''}
            onClick={() => navigate('library')}
          >
            <LayoutGrid size={15} />
            型号库
          </button>
          <button className={flow ? 'active' : ''} onClick={() => navigate('flow')}>
            <Workflow size={16} />
            联动调试 <b>{steps.length}</b>
          </button>
        </div>
        <div className="flowBar">
          <button className="link" onClick={() => navigate('files')}>
            <FolderOpen size={15} />
            方案
          </button>
          <button className="link" onClick={wave}>
            <Activity size={15} />
            波形
          </button>
          <button className="link" onClick={settings}>
            <Settings2 size={15} />
            读数来源
          </button>
        </div>
      </fieldset>
      {blocked && (
        <div className="benchAlert wrap">
          <span>上轮实机已中断。现场核对供电、负载和输出，确认其他程序已停止后输入「已现场核对」。</span>
          <input
            style={{ maxWidth: 136 }}
            aria-label="现场核对"
            value={verified}
            onChange={(e) => sign(e.target.value)}
          />
          <button
            className="link"
            disabled={busy || verified !== '已现场核对'}
            onClick={() => interlock(true)}
          >
            解除暂停
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="benchAlert">
          {error}
          <button className="link" onClick={() => refresh((x) => x + 1)}>
            重新加载
          </button>
        </div>
      )}
      {!catalog ? (
        <div className="waitBox">
          <Cable />
          {error ? '请检查本机 openEXP 配置。仍可手动录入或导入波形。' : '读取本机 openEXP 设备库…'}
        </div>
      ) : diagnose ? (
        <BenchCheck
          slots={slots}
          devices={devices}
          back={() => navigate('overview')}
          lock={lock}
          focus={(s) => {
            navigate('rack')
            focus(s)
          }}
        />
      ) : files ? (
        <BenchFiles
          drivers={devices}
          plan={plan}
          close={() => navigate('flow')}
          lock={lock}
          load={(next) => {
            save(next)
            pick(next.slots[0]?.id || '')
            go(next.steps[0]?.id || '')
            navigate('flow')
          }}
        />
      ) : home ? (
        <div className="rackHome">
          <div className="rackIntro">
            <div>
              <small>
                openEXP　·　{catalog.counts.visa} 款 VISA 仪器　/　{catalog.counts.blocks} 项专用工作块
              </small>
              <h2>{slots.length ? '我的工作台' : '从三台仪器开始'}</h2>
              <p>
                {slots.length
                  ? slots.length + ' 台已添加　·　' + steps.length + ' 步联动计划'
                  : '用电源、万用表和示波器走一遍联测流程。演练仅用模拟数据。'}
              </p>
            </div>
            <div className="homeActions">
              {!slots.length ? (
                <>
                  <button
                    className="primary"
                    onClick={() => {
                      const r = examplePlan(devices)
                      save(r)
                      go(r.steps[0]?.id || '')
                      pick(r.slots[0]?.id || '')
                      navigate('flow')
                    }}
                  >
                    <FlaskConical size={16} />
                    载入三台仪器示例
                  </button>
                  <button className="link" onClick={() => navigate('library')}>
                    浏览型号库 <ArrowRight size={15} />
                  </button>
                </>
              ) : (
                <>
                  <button className="primary" onClick={() => navigate('ai')}>
                    <Sparkles size={16} />
                    AI 编排
                  </button>
                  <button className="link" onClick={() => navigate('flow')}>
                    编辑联动 <ArrowRight size={15} />
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="between">
            <div className="flowBar">
              <h3>{slots.length ? '仪器与读数' : '示例仪器'}</h3>
              <button className="link" onClick={() => consult(true)}>
                <Cable size={15} />
                连接诊断
              </button>
              {!!slots.length && slots.length < 32 && (
                <button className="link" onClick={() => navigate('library')}>
                  <PlusCircle size={15} />
                  添加仪器
                </button>
              )}
            </div>
            {last && (
              <button className="link" onClick={() => navigate('result')}>
                {last.job.mode === 'live' ? '上次实机记录' : '上次演练记录'}　
                {last.job.started ? new Date(last.job.started).toLocaleTimeString() : ''}{' '}
                <ArrowRight size={15} />
              </button>
            )}
          </div>
          <div className="deck">
            {(slots.length
              ? slots
              : ['DP832', 'DM3068', 'DS1054Z'].map((model) => ({
                  model,
                  name: model,
                  id: 'demo' + model,
                  address: '',
                }))
            ).map((row) => {
              const driver = devices.find((d) => d.model === row.model)
              const prev = last?.plan.slots.find(
                (s) => s.id === row.id && s.model === row.model && s.address === row.address
              )
              const t =
                prev &&
                last?.job.events.findLast(
                  (e) => e.event === 'complete' && last.plan.steps[e.index]?.slot === row.id
                )
              const r = t && last?.rows[t.index]
              return driver ? (
                <button
                  key={row.id}
                  className="deckCard"
                  onClick={() => {
                    if (slots.length) {
                      navigate('rack')
                      focus(row)
                    } else {
                      navigate('library')
                      type('')
                      filter('')
                      select(row.model)
                    }
                  }}
                >
                  <div className="between">
                    <small>{driver.kind}</small>
                    <ChevronRight size={15} />
                  </div>
                  <Face driver={driver} />
                  <div>
                    <h3>{row.name || row.model}</h3>
                    <small>
                      {driver.brand} · {driver.port} · {driver.ops.length} 项操作
                    </small>
                  </div>
                  <div className="deckValue">
                    {t && r ? (
                      <>
                        <small>
                          {last?.job.mode === 'live' ? '上次实机' : '上次演练'} · {r.label}
                        </small>
                        <b className={t.status === 'limit' ? 'error' : ''}>{resultLabel(r, t)}</b>
                      </>
                    ) : (
                      <small>
                        {!slots.length
                          ? '查看型号详情'
                          : driver.port === '本机'
                            ? '本机工具'
                            : row.address
                              ? '已填地址 · 未核实在线'
                              : '待填写地址'}
                      </small>
                    )}
                  </div>
                </button>
              ) : null
            })}
          </div>
          {dep && (
            <div className="benchEnv">
              <span>本机依赖</span>
              {[
                dep.visa || 'VISA 未配置',
                dep.serial ? '串口' : '串口未配置',
                dep.gui ? 'Qt' : 'Qt 未配置',
                dep.capture ? 'dumpcap' : '缺少 dumpcap · UDP 采集不可用',
              ].map((t) => (
                <small key={t} className={/未配置|缺少/.test(t) ? 'absent' : ''}>
                  {t}
                </small>
              ))}
              <small>未扫描硬件</small>
            </div>
          )}
        </div>
      ) : flow ? (
        <BenchRun
          identity={identity}
          key={identity ? 'identify' : restore ? 'restored' : ai ? 'mentored' : 'edit'}
          recent={last}
          restore={restore}
          ai={ai}
          finish={finish}
          mentor={mentor}
          plan={plan}
          save={save}
          drivers={devices}
          add={(id) => {
            navigate(slots.length ? 'rack' : 'library')
            if (id) pick(id)
          }}
          lock={lock}
          focus={focusStep}
        />
      ) : (
        <div className="benchGrid">
          <aside className="rackRail">
            {library ? (
              <>
                <label className="rackSearch">
                  <Search size={16} />
                  <input
                    value={q}
                    aria-label="搜索仪器"
                    placeholder="型号或品牌"
                    onChange={(e) => {
                      type(e.target.value)
                      reset()
                    }}
                  />
                </label>
                <select
                  aria-label="仪器分类"
                  value={kind}
                  onChange={(e) => {
                    filter(e.target.value)
                    reset()
                  }}
                >
                  <option value="">全部分类 · {devices.length}</option>
                  {[...new Set(devices.map((d) => d.kind))].map((k) => (
                    <option key={k} value={k}>
                      {k} · {devices.filter((d) => d.kind === k).length}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <button
                className="addStation"
                onClick={() => {
                  run(false)
                  browse(true)
                  reset()
                }}
              >
                <Plus size={16} />
                添加仪器
              </button>
            )}
            <div className="rackList">
              {library
                ? shown.map((row) => (
                    <button
                      key={row.model}
                      className={row === d ? 'active' : ''}
                      onClick={() => {
                        select(row.model)
                        reset()
                      }}
                    >
                      <div>
                        <b>{row.model}</b>
                        <small>
                          {row.brand} · {row.kind}
                        </small>
                      </div>
                      <ChevronRight size={14} />
                    </button>
                  ))
                : slots.map((s) => (
                    <button key={s.id} className={s === slot ? 'active' : ''} onClick={() => focus(s)}>
                      <div>
                        <b>{s.name || s.model}</b>
                        <small>
                          {s.model} · {s.address ? '已填地址' : '待配置'}
                        </small>
                      </div>
                      <ChevronRight size={14} />
                    </button>
                  ))}
            </div>
            <div className="rackStats">
              <i />
              openEXP · {catalog.counts.visa} 款 VISA
              <button title="刷新型号库" onClick={() => refresh((x) => x + 1)}>
                <RotateCw size={13} />
              </button>
            </div>
          </aside>
          {d ? (
            <div className="instrumentDetail" key={slot?.id || d.model}>
              <div className="instrumentHero">
                <Face driver={d} />
                <div>
                  <small>
                    {d.brand}　/　{d.kind}
                  </small>
                  <h2>{d.model === 'DPA932A' ? 'DP932A · 专用' : d.model}</h2>
                  <span>
                    {d.port}
                    {d.channels > 1 ? ' · ' + d.channels + ' 通道' : ''}　{d.ops.length} 项操作
                  </span>
                </div>
                {slot && identification && (
                  <button
                    className="primary"
                    disabled={!slot.address || busy}
                    onClick={identify}
                    title="单独预览标识查询，不运行联动草稿"
                  >
                    核对设备标识
                  </button>
                )}
                {library && (
                  <button className="primary" disabled={slots.length >= 32} onClick={() => add(d)}>
                    <Plus size={16} />
                    加入工作台
                  </button>
                )}
              </div>
              {slot && (
                <div className="slotFields">
                  <label>
                    名称
                    <input
                      aria-label="仪器名称"
                      value={slot.name}
                      maxLength={44}
                      onChange={(e) => edit({ ...slot, name: e.target.value })}
                    />
                  </label>
                  {d.port !== '本机' && (
                    <label>
                      {d.port} 地址
                      <input
                        placeholder={locationHint(d.port)}
                        aria-label="仪器地址"
                        value={slot.address}
                        maxLength={300}
                        onChange={(e) => edit({ ...slot, address: e.target.value.trim() })}
                      />
                    </label>
                  )}
                  <button
                    className="link"
                    disabled={steps.some((x) => x.slot === slot.id)}
                    title="被联动方案引用的仪器须先移除对应步骤"
                    onClick={() => {
                      const list = slots.filter((t) => t !== slot)
                      save({ ...plan, slots: list })
                      if (list.length) focus(list[0])
                      else browse(true)
                    }}
                  >
                    移除
                  </button>
                </div>
              )}
              {slot && ['电子负载', '直流电源', '波形发生器', '射频信号源'].includes(d.kind) && (
                <details className="mentorData">
                  <summary>输出指令上限 · 实机数值设置前核对</summary>
                  <div className="slotFields">
                    {['V', 'A', 'W', 'Vpp'].map((unit) => (
                      <label key={unit}>
                        最大绝对值 {unit}
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={slot.bounds?.[unit] ?? ''}
                          onChange={(e) =>
                            edit({
                              ...slot,
                              bounds: {
                                ...slot.bounds,
                                [unit]: e.target.value ? Number(e.target.value) : undefined,
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <small>
                    适用直流电压、电流、功率设定及专用峰峰值参数。不能代替仪器保护或验证当前输出。
                  </small>
                </details>
              )}
              <div className="opsBar">
                <label className="rackSearch">
                  <Search size={15} />
                  <input
                    aria-label="检索操作"
                    placeholder="搜索操作，如频率、Vpp"
                    value={opSearch}
                    onChange={(e) => find(e.target.value)}
                  />
                </label>
                <select aria-label="操作分类" value={group} onChange={(e) => category(e.target.value)}>
                  <option value="">全部操作 · {d.ops.length}</option>
                  {[...new Set(d.ops.map((o) => o.group))].map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div className="opsList">
                {ops.map((o) => (
                  <button
                    type="button"
                    disabled={steps.length >= 128 || (!slot && slots.length >= 32)}
                    className="opRow"
                    key={o.key}
                    title={slot ? '添加到联动方案' : '添加设备和操作'}
                    onClick={() => {
                      const active = slot || newSlot(d, slots)
                      const next = append(slot ? plan : { ...plan, slots: [...slots, active] }, active, o)
                      save(next)
                      focus(active)
                      go(next.steps.at(-1)!.id)
                      run(true)
                    }}
                  >
                    <div>
                      <b>{o.label}</b>
                      <small>
                        {o.group} · {o.mode === 'native' ? '专用' : 'VISA'}
                        {o.unit ? ' · ' + o.unit : ''}
                      </small>
                    </div>
                    <span className={o.sensitive ? 'sensitive' : ''}>{o.sensitive ? '需复核' : '查询'}</span>
                    <Plus size={15} />
                  </button>
                ))}
                {!ops.length && <small>没有匹配的操作</small>}
              </div>
              <div className="benchNote">
                <Check size={14} />
                本机配置 · 添加和编辑不会连接实机
              </div>
            </div>
          ) : (
            <div className="waitBox">
              <Cable />
              {library ? '没有匹配的型号' : '从型号库添加第一台仪器'}
              <button
                className="link"
                onClick={() => {
                  filter('')
                  type('')
                  run(false)
                  browse(true)
                }}
              >
                浏览全部型号
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
