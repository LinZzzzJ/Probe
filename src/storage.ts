import { api, suggest, type Session, type Board, type Mode } from './model'
export type Alignment = { x: number; y: number; z: number; angle: number }
export const centered = { x: 0, y: 0, z: 0, angle: 0 }
export type Project = Session & {
  cases?: import('./memory').Example[]
  mission?: import('./mission').Mission
  sequence?: string[]
  pending?: string[]
  reference?: import('./reference').Reference
  conditions?: import('./reference').Conditions
  repairs?: import('./reference').Repair[]
  trace?: import('./signal').Trace
  investigations?: import('./reasoning').Investigation[]
  links?: import('./topology').Link[]
  bom?: import('./library').PartData[]
  docs?: import('./library').Guide[]
  photo?: { file: File; corners: { x: number; y: number }[] }
  id: string
  updated: number
  file?: File
  offset?: Alignment
  mode: Mode
}
export function project(session: Session, mode: Mode, file?: File): Project {
  return { ...session, mode, id: crypto.randomUUID(), updated: Date.now(), file }
}
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('probe-local', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' })
  req.onerror = () => reject(req.error)
  req.onsuccess = () => resolve(req.result)
})
async function transact<T>(
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const t = (await db).transaction('projects', mode)
  const req = action(t.objectStore('projects'))
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve(req.result)
    t.onabort = () => reject(t.error)
  })
}
import { needsSnapshot } from './checkpoint'
export const recent = async () =>
  (await transact<Project[]>('readonly', (s) => s.getAll()))
    .filter((p) => !p.id.startsWith('restore:') && !p.id.startsWith('auto:'))
    .sort((a, b) => b.updated - a.updated)
export const discard = (id: string) =>
  transact('readwrite', (s) => {
    s.delete('restore:' + id)
    s.delete('auto:' + id)
    return s.delete(id)
  })
export const checkpoint = (p: Project) =>
  transact('readwrite', (s) =>
    s.put({ ...p, id: 'restore:' + p.id, pending: undefined, updated: Date.now() })
  )
export const recovery = (id: string) =>
  transact<Project | undefined>('readonly', (s) => s.get('restore:' + id))
export const automatic = (id: string) => transact<Project | undefined>('readonly', (s) => s.get('auto:' + id))
export async function save(p: Project) {
  const current = { ...p, updated: Date.now() }
  try {
    await transact('readwrite', (s) => {
      const read = s.get(p.id)
      read.onsuccess = () => {
        const prior = read.result
        if (needsSnapshot(prior, current))
          s.put({ ...prior, id: 'auto:' + p.id, pending: undefined, updated: current.updated })
      }
      return s.put(current)
    })
    return true
  } catch (error) {
    if (!(error instanceof DOMException) || !['QuotaExceededError', 'AbortError'].includes(error.name))
      throw error
    await transact('readwrite', (s) => {
      s.delete('auto:' + p.id)
      return s.put(current)
    })
    return false
  }
}
export const mechanical = (file: File) => /\.(stl|step|stp)$/i.test(file.name)
export async function parse(files: File[]): Promise<Project> {
  const mech = files.filter(mechanical)
  const eda = files.filter((f) => !mechanical(f))
  if (!eda.length) throw Error('请选择 PCB 或原理图，单独的结构文件请在结构面板加载。')
  if (mech.length > 1) throw Error('每次只支持一份结构模型。')
  if (eda.reduce((n, f) => n + f.size, 0) > 32 * 1024 * 1024) throw Error('电路设计文件总计不能超过 32 MiB。')
  const docs = await Promise.all(
    eda.map(
      (file) =>
        new Promise<{ name: string; content: string }>((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve({ name: file.name, content: (r.result as string).split(',')[1] })
          r.onerror = () => reject(Error('文件读取失败'))
          r.readAsDataURL(file)
        })
    )
  )
  const board = await api<Board>('import', { files: docs })
  const steps = suggest(board)
  return project({ board, steps, current: 0, history: [] }, 'manual', mech[0])
}
export function download(text: string, name: string, type = 'text/csv') {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=UTF-8' }))
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
