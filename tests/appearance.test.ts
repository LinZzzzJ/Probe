import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAppearance } from '../src/appearance'
test('explicit appearance takes precedence over OS; unknown values follow the system', () => {
  for (const dark of [true, false]) {
    for (const fixed of ['light', 'dark']) assert.equal(resolveAppearance(fixed, dark), fixed)
    for (const raw of ['auto', 'other', null])
      assert.equal(resolveAppearance(raw, dark), dark ? 'dark' : 'light')
  }
})
