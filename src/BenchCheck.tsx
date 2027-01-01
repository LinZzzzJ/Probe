import { useState } from 'react'
import { ArrowLeft, Search, CheckCircle2, AlertCircle } from 'lucide-react'
import { api } from './model'
import type { Slot, Driver } from './bench'
type Port = { port: string; value: string }
export function BenchCheck({
  slots,
  devices,
  back,
  focus,
  lock,
}: {
  slots: Slot[]
  devices: Driver[]
  back: () => void
  focus: (s: Slot) => void
  lock: (v: boolean) => void
}) {
  const [issues, set] = useState<string[]>(),
    [busy, wait] = useState(false),
    [error, note] = useState(''),
    [detected, show] = useState<Port[]>()
  async function request(scan: boolean) {
    lock(true)
    wait(true)
    note('')
    try {
      if (scan) {
        const r = await api<{ ports: Port[]; messages: string[] }>('bench', {
          action: 'ports',
          confirmed: true,
        })
        show(r.ports)
        note(r.messages.join(' '))
      } else {
        const r = await api<{ issues: string[] }>('bench', {
          action: 'diagnose',
          slots: slots.map(({ model, address }) => ({ model, address })),
        })
        set(r.issues)
      }
    } catch (e) {
      note((e as Error).message)
    } finally {
      wait(false)
      lock(false)
    }
  }
  return (
    <div className="runner">
      <div className="planBoard">
        <div className="between">
          <button className="link" disabled={busy} onClick={back}>
            <ArrowLeft size={16} />
            返回概览
          </button>
          <small>配置检查 · 不发送仪器指令</small>
        </div>
        <div className="flowList conductor">
          <h2>连接诊断</h2>
          <p>检查驱动、地址格式和重复占用。点选设备可修改配置，或单独核对标识。</p>
          {slots.map((s, i) => (
            <button className="fileChoice" key={s.id} onClick={() => focus(s)} disabled={busy}>
              {!issues ? <b>{i + 1}</b> : issues[i] ? <AlertCircle /> : <CheckCircle2 />}
              <div>
                <b>{s.name || s.model}</b>　{devices.find((d) => d.model === s.model)?.port}
                <small>{s.address || '未填地址'}</small>
                {issues && (
                  <small className={issues[i] ? 'error' : 'blue'}>
                    {issues[i] || '配置通过 · 尚未核实在线'}
                  </small>
                )}
              </div>
            </button>
          ))}
          {!slots.length && <p>请先从型号库添加设备。</p>}
        </div>
      </div>
      <aside className="controlRail">
        <div className="railBody">
          <section className="inspector">
            <h3>本机端口</h3>
            <small>仅在点击后列出串口与 USB VISA。端口存在不代表设备型号正确。</small>
            <button className="secondary" disabled={busy} onClick={() => request(true)}>
              <Search size={15} />
              查找本机端口
            </button>
            {detected?.map((p, i) => (
              <code key={i}>
                {p.port}　{p.value}
              </code>
            ))}
            {detected && !detected.length && <small>没有发现可列出的端口。也可手动填写地址。</small>}
            {error && <p className="error">{error}</p>}
          </section>
        </div>
        <div className="runControls">
          <button className="primary" disabled={busy || !slots.length} onClick={() => request(false)}>
            {busy ? '检查中…' : '检查配置'}
          </button>
        </div>
      </aside>
    </div>
  )
}
