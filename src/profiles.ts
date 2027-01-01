import type { ApiConfig } from './model'

export const profileId = (a: ApiConfig) => JSON.stringify([a.provider, a.baseUrl, a.model])
const session = new Map<string, string>()
const key = 'probe-models-v3'
export function cleanConfig(v: ApiConfig): ApiConfig {
  const { baseUrl, model, provider } = v
  if (
    !['openai', 'anthropic'].includes(provider) ||
    typeof baseUrl !== 'string' ||
    typeof model !== 'string' ||
    /[?#@]/.test(baseUrl)
  )
    throw Error('服务配置无效')
  return { baseUrl, model, provider, apiKey: '' }
}
export function presets(current: ApiConfig) {
  const list = [current]
  try {
    for (const row of JSON.parse(localStorage.getItem(key) || '[]')) {
      const v = cleanConfig(row)
      if (!list.some((a) => profileId(a) === profileId(v)))
        list.push({ ...v, apiKey: session.get(profileId(v)) || '' })
    }
  } catch {}
  return list.filter((x) => x.baseUrl && x.model).slice(0, 10)
}
export function remember(v: ApiConfig) {
  if (!v.model || !v.baseUrl) return
  try {
    const rows = presets(v).map(cleanConfig)
    session.set(profileId(v), v.apiKey)
    localStorage.setItem(
      key,
      JSON.stringify(rows.map(({ baseUrl, model, provider }) => ({ baseUrl, model, provider })))
    )
  } catch {}
}
export function forget(v: ApiConfig) {
  const id = profileId(v)
  session.delete(id)
  try {
    const keep = presets(v).filter((a) => profileId(a) !== id)
    localStorage.setItem(
      key,
      JSON.stringify(keep.map(({ baseUrl, model, provider }) => ({ baseUrl, model, provider })))
    )
  } catch {}
}
export const caption = (v: ApiConfig) => v.model + ' · ' + (v.baseUrl.split('/')[2] || v.provider)
