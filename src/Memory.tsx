import { useEffect, useState } from 'react'
import { memories, shareCase, importCase, similar, type Example, recallTopic } from './memory'
import { recent, download, type Project } from './storage'
import type { Topic } from './reasoning'
const key = 'probe-case-library'
export function Memory({
  p,
  review,
  quality,
}: {
  p: Project
  review: (t: Topic) => void
  quality: () => void
}) {
  const [q, set] = useState(p.mission?.goal || ''),
    [other, show] = useState<Example[]>([]),
    [shared, add] = useState<Example[]>([]),
    [err, note] = useState(''),
    [item, pick] = useState<Example>()
  useEffect(() => {
    recent()
      .then((xs) => show(xs.filter((x) => x.id !== p.id).flatMap(memories)))
      .catch(() => note('无法加载其他工程'))
    try {
      const from = JSON.parse(localStorage.getItem(key) || '[]')
      if (Array.isArray(from)) add(from)
    } catch {}
  }, [p.id])
  const list = similar([...memories(p), ...other, ...shared], q)
  return (
    <div className="stack ledger">
      <div className="between">
        <h3>已验证任务与维修记录</h3>
        <button className="link" onClick={quality}>
          登记维修 →
        </button>
      </div>
      <input
        style={{ width: '100%' }}
        placeholder="输入现象、网络或位号"
        aria-label="检索案例"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <small>只检索本机记录。完成验收的任务和复测通过的维修记录自动收录。外部案例单独标注。</small>
      <div className="netCards">
        {list.slice(0, 80).map(({ row, hits }, i) => (
          <article key={i}>
            <div className="between wrap">
              <b>{row.issue}</b>
              <small>
                {row.origin} · {row.mode} · {new Date(row.when).toLocaleDateString()}
              </small>
            </div>
            {hits.length > 0 && <small>匹配　{hits.slice(0, 8).join('　')}</small>}
            <p>{row.action}</p>
            <b>{row.proof}</b>
            <div className="flowBar">
              <button className="link" onClick={() => review(recallTopic(row, q))}>
                用 AI 对比本次现象
              </button>
              <button className="link" onClick={() => pick(row)}>
                预览导出
              </button>
            </div>
          </article>
        ))}
      </div>
      {!list.length && <p>尚无匹配案例。可以更换关键词，或导入团队提供的案例文件。</p>}
      {item && (
        <div className="statPanel">
          <p>导出内容不含工程名和序列号字段，请再次核对自由文本。</p>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{shareCase(item)}</pre>
          <button
            className="link"
            onClick={() => download(shareCase(item), 'Probe-case.json', 'application/json')}
          >
            确认导出
          </button>
        </div>
      )}
      <label>
        导入团队案例 · 最多保留 100 份
        <input
          style={{ width: '100%' }}
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              if (f.size > 65536) throw Error('案例过大')
              const next = [importCase(await f.text()), ...shared].slice(0, 100)
              localStorage.setItem(key, JSON.stringify(next))
              add(next)
              set('')
              note('已导入，内容待核验')
            } catch (e) {
              note((e as Error).message)
            }
          }}
        />
      </label>
      {err && <small>{err}</small>}
    </div>
  )
}
