import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from '../src/launch'

// Node runs each test file in its own process. Drive both animation timelines
// with explicit completion events, independent of wall-clock time or a GPU.
function timeline() {
  let finish!: () => void
  let cancel!: () => void
  const finished = new Promise<void>((resolve, reject) => {
    finish = resolve
    cancel = () => reject(new Error('cancelled'))
  })
  return { finished, finish, cancel }
}

function fixture() {
  const intro = timeline()
  const board = timeline()
  const flight = timeline()
  const win = new EventTarget()
  const motion = Object.assign(new EventTarget(), { matches: false })
  const skip = new EventTarget()
  const status = { textContent: '' }
  const retry = { hidden: true, focus() {} }
  const root = { inert: false, querySelector: () => null }
  const states = new Set<string>()
  let flights = 0
  const layers = new Map<string, unknown>([
    ['.launch-circuit', { getAnimations: () => [intro] }],
    ['.launch-info', { querySelector: () => status }],
    [
      '.launch-badge',
      {
        getBoundingClientRect: () => ({ width: 100 }),
        animate: () => {
          flights++
          return flight
        },
      },
    ],
  ])
  const screen = {
    hidden: true,
    querySelector: (name: string) => layers.get(name),
    classList: { add: (key: string) => states.add(key), contains: (key: string) => states.has(key) },
  }
  const ids = new Map<string, unknown>([
    ['root', root],
    ['launch', screen],
    ['launch-skip', skip],
    ['launch-retry', retry],
  ])
  const doc = Object.assign(new EventTarget(), { hidden: false, getElementById: (id: string) => ids.get(id) })
  Object.assign(globalThis, { window: win, document: doc, matchMedia: () => motion, HTMLElement: class {} })
  return { root, screen, motion, win, doc, intro, board, flight, status, skip, retry, flights: () => flights }
}

test('early workbench draw still allows the launch to resolve into the toolbar', async () => {
  const f = fixture()
  const done = launch(async () => {})
  assert.equal(f.root.inert, true)
  f.intro.finish()
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(f.flights(), 1)
  assert.equal(f.screen.hidden, false)
  f.flight.finish()
  await done
  assert.equal(f.root.inert, false)
  assert.equal(f.screen.hidden, true)
})

test('skip cancels motion but cannot expose a partially restored project', async () => {
  const f = fixture()
  const done = launch(async (stage) => {
    stage('正在载入结构模型…')
    await f.board.finished
  })
  f.skip.dispatchEvent(new Event('click'))
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(f.screen.hidden, false)
  assert.equal(f.root.inert, true)
  assert.equal(f.status.textContent, '正在载入结构模型…')
  f.board.finish()
  await done
  assert.equal(f.flights(), 0)
  assert.equal(f.root.inert, false)
})

test('reduced motion and background loads need no animation frames', async () => {
  for (const mode of ['reduce', 'hidden']) {
    const f = fixture()
    f.motion.matches = mode === 'reduce'
    f.doc.hidden = mode === 'hidden'
    await launch(async () => {})
    assert.equal(f.root.inert, false)
    assert.equal(f.flights(), 0)
  }
})

test('Escape stops a replay and releases the keyboard handler', async () => {
  const f = fixture()
  const done = launch()
  const escape = () =>
    f.win.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }))
  assert.equal(escape(), false)
  await done
  assert.equal(f.screen.hidden, true)
  assert.equal(escape(), true)
})

test('missing workbench module exposes a retry action', async (t) => {
  t.mock.method(console, 'error', () => {})
  const f = fixture()
  await launch(async () => {
    throw new Error('missing module')
  })
  assert.equal(f.retry.hidden, false)
  assert.equal(f.root.inert, true)
  assert.equal(f.screen.hidden, false)
  assert.match(f.status.textContent, /重试/)
})
