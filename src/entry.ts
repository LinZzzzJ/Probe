import { launch } from './launch'

import { initAppearance } from './appearance'

initAppearance()
void launch(async (stage) => {
  const { boot } = await import('./main')
  await boot(stage)
})
