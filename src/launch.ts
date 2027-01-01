type Prepare = (stage: (message: string) => void) => Promise<void>

// Replaying the mark must never re-open a project or remount a live workbench.
export async function launch(prepare?: Prepare) {
  const root = document.getElementById('root')!
  const screen = document.getElementById('launch')!
  const skip = document.getElementById('launch-skip')!
  const retry = document.getElementById('launch-retry')!
  const info = screen.querySelector<HTMLElement>('.launch-info')!
  const status = info.querySelector('[role="status"]')!
  const badge = screen.querySelector<HTMLElement>('.launch-badge')!
  const circuit = screen.querySelector<SVGElement>('.launch-circuit')!
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const focus = document.activeElement
  const listeners = new AbortController()
  const { signal } = listeners
  let intro: Animation | undefined
  let flight: Animation | undefined
  function skipMotion() {
    screen.classList.add('still')
    intro?.cancel()
    flight?.cancel()
    skip.hidden = true
  }
  // Reduced motion suppresses autoplay. A deliberate replay is still available.
  screen.className = prepare ? '' : 'replay'
  root.inert = true
  screen.hidden = false
  info.hidden = !prepare
  skip.hidden = false
  const stage = (message: string) => {
    status.textContent = message
  }
  skip.addEventListener('click', skipMotion, { signal })
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      skipMotion()
    },
    { capture: true, signal }
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) skipMotion()
    },
    { signal }
  )
  motion.addEventListener('change', skipMotion, { signal })

  try {
    // Wait for the actual CSS timeline and the initial board draw in parallel.
    if (!document.hidden && !(prepare && motion.matches)) intro = circuit.getAnimations?.()[0]
    if (!intro) skipMotion()
    await Promise.all([intro?.finished.catch(() => {}), prepare?.(stage)])
    info.hidden = true
    if (!screen.classList.contains('still')) {
      const to = root.querySelector('.brand-mark')?.getBoundingClientRect()
      const from = badge.getBoundingClientRect()
      screen.classList.add('leaving')
      const target = to?.width
        ? {
            transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`,
          }
        : { opacity: 0 }
      flight = badge.animate([{}, target], {
        duration: 430,
        easing: 'cubic-bezier(.55, 0, .2, 1)',
        fill: 'forwards',
      })
      await flight.finished.catch(() => {})
    }
    screen.hidden = true
    screen.className = ''
    flight?.cancel()
    root.inert = false
    if (!prepare && focus instanceof HTMLElement) focus.focus({ preventScroll: true })
  } catch (error) {
    console.error(error)
    skipMotion()
    info.hidden = false
    stage('工作台启动失败，请检查本地服务后重试。')
    retry.hidden = false
    retry.onclick = () => location.reload()
    retry.focus()
  } finally {
    listeners.abort()
  }
}
