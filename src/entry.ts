import { launch } from './launch'

void launch(async (stage) => {
  const { boot } = await import('./main')
  await boot(stage)
})
