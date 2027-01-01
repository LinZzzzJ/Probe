import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { api, type ApiConfig } from './model'
import { caption } from './profiles'
import type { Project } from './storage'
import type { Mission } from './mission'
import { type Study, type Investigation } from './reasoning'
import { consent, applies, followRequest, type Follow, checkAnswer } from './follow'
export function useFollowing(p: Project, config: ApiConfig, update: Dispatch<SetStateAction<Project>>) {
  const [state, set] = useState<Follow>()
  const serial = useRef(0)
  const current = state && applies(state, p, config) ? state : undefined
  function stop() {
    serial.current++
    set(undefined)
  }
  useEffect(() => {
    if (state && (!current || (!p.mission?.active && state.left > 0))) stop()
  }, [state, current, p.mission?.active])
  function begin(m: Mission, enabled: boolean, answer?: Investigation) {
    serial.current++
    set(consent(p, m, config, enabled, answer))
  }
  async function recorded(next: Project) {
    const m = next.mission
    if (!current || !p.mission?.active || !m || current.left < 1 || current.waiting || current.error) return
    const stamp = ++serial.current
    const pending = {
      ...current,
      answer: undefined,
      left: m.active ? current.left - 1 : 0,
      at: next.history.length,
    }
    set({ ...pending, waiting: true })
    try {
      const input = followRequest(next, m)
      const { study } = await api<{ study: Study }>('ai', {
        ...config,
        action: 'review',
        task: 'guide',
        question: input.question,
        evidence: input.evidence.map((x) => ({ id: x.id, text: x.group + ' · ' + x.text })),
      })
      if (stamp !== serial.current) return
      checkAnswer(study, input.evidence, m.active ? 'S' + (next.current + 1) : '')
      const answer: Investigation = {
        ...input,
        study,
        steps: next.steps.map((s) => s.id),
        model: caption(config),
        recordCount: next.history.length,
        when: new Date().toISOString(),
      }
      set({ ...pending, answer })
      update((prev) =>
        applies(pending, prev, config) && prev.mission === m
          ? { ...prev, investigations: [answer, ...(prev.investigations || [])].slice(0, 30) }
          : prev
      )
    } catch (e) {
      if (stamp === serial.current) set({ ...pending, error: (e as Error).message, left: 0 })
    }
  }
  return { current, stop, begin, recorded }
}
