import { useState } from 'react'
import { presets, profileId, caption, roles, roleSelections, assign } from './profiles'
import type { ApiConfig } from './model'
export function Roster({ config, settings }: { config: ApiConfig; settings: () => void }) {
  const [choices, change] = useState(roleSelections),
    [error, note] = useState('')
  const rows = presets(config)
  return (
    <div className="stack ledger">
      <div className="between">
        <h3>按任务选择模型</h3>
        <button className="link" onClick={settings}>
          管理模型 →
        </button>
      </div>
      <small>
        快速问答使用当前模型。其他任务可指定独立服务，发送前请核对地址。密钥只在本次运行期间保留。
      </small>
      {Object.entries(roles).map(([key, label]) => (
        <label key={key} className="between wrap">
          {label}
          <select
            aria-label={label}
            style={{ maxWidth: '72%' }}
            value={rows.some((r) => profileId(r) === choices[key]) ? choices[key] : ''}
            onChange={(e) => {
              try {
                change(assign(key, e.target.value))
                note('')
              } catch {
                note('无法保存设置')
              }
            }}
          >
            <option value="">{key === 'critique' ? '优先使用另一模型' : '跟随当前模型'}</option>
            {rows.map((r) => (
              <option key={profileId(r)} value={profileId(r)}>
                {caption(r)}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error && <small>{error}</small>}
      {!rows.length && <p>请先添加模型。视觉检查需要支持图片输入的服务。</p>}
    </div>
  )
}
