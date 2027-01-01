import type { Rack } from './bench'
import { api } from './model'
import type { Job, Preview, Latest } from './benchPlan'

export async function runConfirmed(
  plan: Rack,
  preview: Preview,
  risk: string,
  notify: (j: Job) => void
): Promise<Latest> {
  if (preview.mode !== 'live' || !plan.guided) throw Error('请重新预览实机操作。')
  let job = await api<Job>('bench', {
    action: 'start',
    mode: 'live',
    confirmed: true,
    ticket: preview.ticket,
    risk,
  })
  notify(job)
  let errors = 0
  while (job.status === 'running') {
    await new Promise((r) => setTimeout(r, 360))
    try {
      job = await api<Job>('bench', { action: 'status', job: job.job })
      notify(job)
      errors = 0
    } catch {
      if (++errors >= 6) {
        try {
          await api('bench', { action: 'stop', job: job.job })
        } catch {}
        throw Error('状态未知，请先检查现场并在仪器中心核对本次运行。')
      }
    }
  }
  if (job.status !== 'success') throw Error(job.message || '采集已停止，请核对仪器。')
  return { plan, rows: preview.rows, job }
}
