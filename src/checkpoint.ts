import type { Project } from './storage'
export function needsSnapshot(old: Project | undefined, current: Project) {
  if (!old || old.id !== current.id) return false
  return (
    old.history.length !== current.history.length ||
    old.history.at(-1)?.when !== current.history.at(-1)?.when ||
    JSON.stringify(old.steps) !== JSON.stringify(current.steps) ||
    old.trace?.when !== current.trace?.when
  )
}
