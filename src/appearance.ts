export const choices = ['auto', 'light', 'dark'] as const
export type Appearance = (typeof choices)[number]
export function resolveAppearance(choice: string | null, darkSystem: boolean) {
  return choice === 'light' || choice === 'dark' ? choice : darkSystem ? 'dark' : 'light'
}

const key = 'probe-appearance'
let choice: Appearance = 'auto'
const listeners = new Set<() => void>()
export const preference = () => choice
export const isDark = () => document.documentElement.dataset.theme === 'dark'
export function subscribe(update: () => void) {
  listeners.add(update)
  return () => {
    listeners.delete(update)
  }
}
function apply(next: Appearance) {
  choice = next
  const theme = resolveAppearance(choice, matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#1c1c1e' : '#ffffff')
  listeners.forEach((fn) => fn())
}
export function setAppearance(next: Appearance) {
  try {
    localStorage.setItem(key, next)
  } catch {
    /* Keep session preferences even without storage. */
  }
  apply(next)
}
export function initAppearance() {
  function restore() {
    let stored: Appearance | null = null
    try {
      stored = localStorage.getItem(key) as Appearance | null
    } catch {
      /* private storage */
    }
    apply(stored && choices.includes(stored) ? stored : 'auto')
  }
  restore()
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (choice === 'auto') apply('auto')
  })
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) restore()
  })
}
