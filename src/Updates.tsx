import { useState } from 'react'
import { api } from './model'
type Release = { version: string; newer: boolean; digest?: string; size?: number; path?: string }
export function Updates() {
  const host = window as Window & {
    probeDesktop?: 'source' | 'portable'
    chrome?: { webview?: { postMessage: (value: string) => void } }
  }
  const desktop = host.probeDesktop
  const send = (action: string) => host.chrome?.webview?.postMessage(action)
  const [info, show] = useState<Release>(),
    [busy, set] = useState(''),
    [error, note] = useState('')
  async function request(action: 'check' | 'download') {
    set(action === 'check' ? '正在检查…' : '正在下载并校验…')
    note('')
    try {
      const next = await api<Release>('updates', {
        action,
        ...(action === 'download' ? { version: info?.version, digest: info?.digest } : {}),
      })
      show(next)
    } catch (e) {
      note((e as Error).message)
      show(undefined)
    } finally {
      set('')
    }
  }
  return (
    <section className="stack">
      {desktop && (
        <div className="between">
          <button disabled={!!busy} onClick={() => send('probe-settings')}>
            运行环境
          </button>
          <button disabled={!!busy} onClick={() => send('probe-upgrade')}>
            {desktop === 'source' ? '同步源码并验证' : '更新便携版'}
          </button>
        </div>
      )}
      <div className="between">
        <button className="link" disabled={!!busy} onClick={() => request('check')}>
          {busy || '检查更新'}
        </button>
        <small>仅在点击时连接 GitHub</small>
      </div>
      {error && <p className="error">{error}</p>}
      {info &&
        (!info.newer ? (
          <small>当前已是最新版本或更高版本</small>
        ) : desktop ? (
          <small>
            有新版本 {info.version}，可在上方{desktop === 'source' ? '同步源码' : '更新便携版'}。
          </small>
        ) : info.path ? (
          <p style={{ overflowWrap: 'anywhere' }}>
            已校验并存入 {info.path}。请备份工程后解压到新目录，手动运行。
          </p>
        ) : (
          <div className="statPanel">
            <h3>Probe {info.version}</h3>
            <p>下载到本机 Downloads 目录，保留原版本。安装包未签名。</p>
            <button disabled={!!busy} className="primary" onClick={() => request('download')}>
              下载并校验 · {((info.size || 0) / 1048576).toFixed(1)} MiB
            </button>
          </div>
        ))}
    </section>
  )
}
