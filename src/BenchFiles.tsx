import { useState, useRef } from 'react'
import { ArrowLeft, FileDown, FolderOpen, AppWindow, FileJson } from 'lucide-react'
import { api } from './model'
import { download } from './storage'
import type { Driver, Rack } from './bench'
import { describe, hint } from './benchPlan'
export function BenchFiles({
  drivers,
  plan,
  load,
  close,
  lock,
}: {
  drivers: Driver[]
  plan: Rack
  load: (plan: Rack) => void
  close: () => void
  lock: (b: boolean) => void
}) {
  const [busy, set] = useState(false),
    [err, note] = useState(''),
    [status, show] = useState(''),
    [candidate, pick] = useState<Rack>()
  const input = useRef<HTMLInputElement>(null)
  async function act(fn: () => Promise<void>) {
    set(true)
    lock(true)
    note('')
    show('')
    try {
      await fn()
    } catch (e) {
      note((e as Error).message)
    } finally {
      lock(false)
      set(false)
    }
  }
  async function inspect(file: File) {
    pick(undefined)
    if (file.size > 2_500_000) throw Error('方案文件上限 2.5 MB。')
    const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''))
    const next =
      data?.model === 'DETECTOR_EXPERIMENT'
        ? (await api<{ plan: Rack }>('bench', { action: 'import', document: data })).plan
        : (await import('./benchFiles')).parsePlan(data, drivers)
    await api('bench', { action: 'preview', plan: next, mode: 'demo' })
    pick(next)
  }
  return (
    <div className="runner">
      <div className="planBoard">
        <div className="between">
          <button className="link" onClick={close} disabled={busy}>
            <ArrowLeft size={16} />
            返回联动
          </button>
          <small>当前方案 · {plan.steps.length} 步</small>
        </div>
        <div className="flowList conductor">
          <h2>实验与方案</h2>
          {candidate ? (
            <>
              <h3>
                导入预览 · {candidate.slots.length} 台 · {candidate.steps.length} 步
              </h3>
              <div className="benchCare">
                应用会替换当前仪器和步骤。请先导出需要保留的方案。导入后处于演练模式。
              </div>
              {candidate.slots.map((s) => (
                <div key={s.id}>
                  <b>{s.name}</b>　<small>{s.address || '无地址'}</small>
                </div>
              ))}
              {candidate.steps.map((s, i) => (
                <div key={s.id} className="fileChoice">
                  <b>{i + 1}</b>
                  <div>
                    {describe(candidate, drivers, s).d?.model}　{describe(candidate, drivers, s).op?.label}
                    <small>
                      {hint(s.params)} {s.gate ? ' · 停止区间 ' + s.gate.join(' – ') : ''}
                    </small>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              <button className="fileChoice" disabled={busy} onClick={() => input.current?.click()}>
                <FolderOpen />
                <div>
                  <b>导入方案</b>
                  <small>Probe 方案或 openEXP 顺序实验 JSON，先预览再应用</small>
                </div>
              </button>
              <input
                hidden
                type="file"
                accept=".json,application/json"
                ref={input}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void act(() => inspect(f))
                }}
              />
              <button
                className="fileChoice"
                disabled={busy || !plan.steps.length}
                onClick={() =>
                  act(async () => {
                    await api('bench', { action: 'preview', plan, mode: 'demo' })
                    const { portable } = await import('./benchFiles')
                    download(JSON.stringify(portable(plan), null, 2), 'Probe-bench.json', 'application/json')
                  })
                }
              >
                <FileDown />
                <div>
                  <b>导出 Probe 方案</b>
                  <small>保留操作、参数和停止条件，移除仪器别名和连接地址</small>
                </div>
              </button>
              <button
                className="fileChoice"
                disabled={busy || !plan.steps.length}
                onClick={() =>
                  act(async () => {
                    const { document } = await api<{ document: unknown }>('bench', { action: 'export', plan })
                    download(JSON.stringify(document, null, 2), 'Probe_experiment.json', 'application/json')
                  })
                }
              >
                <FileJson />
                <div>
                  <b>导出 openEXP 实验 · 含地址</b>
                  <small>需填写实际地址。通过原生格式校验后生成，不执行实验</small>
                </div>
              </button>
            </>
          )}
          {busy && <small>正在处理…</small>}
          {err && (
            <p role="alert" className="error">
              {err}
            </p>
          )}
          {status && <p>{status}</p>}
        </div>
      </div>
      <aside className="controlRail">
        <div className="railBody">
          <section className="inspector">
            <AppWindow size={26} />
            <h3>openEXP 工作台</h3>
            <p>在原工作台处理循环、条件、扫描、保护、清理和自定义扩展。</p>
            <small>导入只提取顺序步骤、固定参数与所用设备。窗口布局、可选连接和本机路径不迁移。</small>
            <div className="benchCare">两个程序独立运行，使用同一仪器前请先释放连接。</div>
          </section>
        </div>
        <div className="runControls">
          {candidate ? (
            <>
              <button className="primary" disabled={busy} onClick={() => load(candidate)}>
                替换为此方案
              </button>
              <button className="secondary" disabled={busy} onClick={() => pick(undefined)}>
                取消导入
              </button>
            </>
          ) : (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await api('bench', { action: 'workspace', confirmed: true })
                  show('已请求打开本机 openEXP。')
                })
              }
            >
              打开本机 openEXP ↗
            </button>
          )}
        </div>
      </aside>
    </div>
  )
}
