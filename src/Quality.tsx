import { useState, useEffect } from 'react'
import { recent, download, type Project } from './storage'
import { baseline, comparisons, comparisonText, tableCSV, type Repair, type Conditions } from './reference'
import { stepTitle } from './labels'
import { units, pretty, sources } from './model'
import './quality.css'
export function Quality({
  p,
  update,
  start,
  go,
}: {
  p: Project
  update: (p: Project) => void
  start: (p: Project) => void
  go: (i: number) => void
}) {
  const [tab, select] = useState(0),
    [setup, fill] = useState<Conditions>(
      p.conditions || { serial: '', revision: p.board.demo ? 'Rev A' : '', setup: '' }
    ),
    [next, serial] = useState(''),
    [verified, check] = useState(false),
    [error, fail] = useState('')
  const [others, load] = useState<Project[]>([]),
    [q, set] = useState(''),
    [issue, describe] = useState(''),
    [action, repair] = useState(''),
    [state, status] = useState('待复测')
  useEffect(() => {
    recent()
      .then((l) => load(l.filter((s) => s.id !== p.id)))
      .catch(() => fail('历史检索失败'))
  }, [p.id])
  const rows = comparisons(p),
    step = p.steps[p.current],
    ref = p.reference
  const cases = [p, ...others]
    .flatMap((a) => (a.repairs || []).map((r) => ({ ...r, name: a.board.name })))
    .filter((r) => Object.values(r).join(' ').toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.when.localeCompare(a.when))
  const valid = setup.serial.trim() && setup.revision.trim() && setup.setup.trim()
  function clone() {
    try {
      const reference = baseline(p, setup)
      start({
        ...p,
        reference,
        id: crypto.randomUUID(),
        conditions: { ...setup, serial: next.trim() },
        history: [],
        cases: [],
        repairs: [],
        trace: undefined,
        investigations: [],
        current: 0,
        board: { ...p.board, name: p.board.name + ' · ' + next.trim() },
      })
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <section className="sheetView">
      <div className="segment full">
        {['良品对比', '故障库'].map((s, i) => (
          <button
            key={s}
            className={i === tab ? 'chosen' : ''}
            onClick={() => {
              select(i)
              fail('')
            }}
          >
            {s}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <>
          <div className="runFields">
            {(['revision', 'serial', 'setup'] as const).map((k, i) => (
              <label key={k}>
                {['硬件版次', '板卡编号', '工况与仪表设置'][i]}
                <input
                  maxLength={110}
                  value={setup[k]}
                  onChange={(e) => {
                    fill({ ...setup, [k]: e.target.value })
                    check(false)
                  }}
                />
              </label>
            ))}
          </div>
          <button
            className="link"
            disabled={!valid}
            onClick={() => {
              update({ ...p, conditions: setup })
              fail('已保存本轮工况')
            }}
          >
            保存本轮信息
          </button>
          {ref && (
            <>
              <h3>
                基准 {ref.conditions.serial}　→　{p.conditions?.serial}
              </h3>
              <small>
                {ref.conditions.revision} · {ref.conditions.setup} · {new Date(ref.when).toLocaleString()}
              </small>
              <div className="compareList">
                <div>
                  <b>测点</b>
                  <b>基准</b>
                  <b>实测</b>
                  <b>偏差</b>
                </div>
                {rows.map(({ original: a, actual: b, label }) => {
                  const i = p.steps.findIndex((t) => t.id === a.step.id)
                  return (
                    <button key={a.step.id} disabled={i < 0} onClick={() => go(i)}>
                      <span>
                        {a.step.point.ref}
                        <small>{stepTitle(a.step)}</small>
                      </span>
                      <span>
                        {pretty(a.value)} {units(a.step)}
                        <small>
                          {sources[a.mode]} · {a.device}
                        </small>
                      </span>
                      <span className={b?.verdict === '异常' ? 'error' : ''}>
                        {b ? pretty(b.value) + ' ' + units(b.step) : '—'}
                        <small>{b?.verdict}</small>
                      </span>
                      <b>{label}</b>
                    </button>
                  )
                })}
              </div>
              <button
                className="secondary"
                onClick={() =>
                  download(
                    tableCSV([
                      ['基准', '本轮', '版次', '工况'],
                      [
                        ref.conditions.serial,
                        p.conditions?.serial || '',
                        ref.conditions.revision,
                        ref.conditions.setup,
                      ],
                      ['测试', '测点', '基准来源', '基准设备', '基准', '本轮', '单位', '差异', '设计判定'],
                      ...comparisonText(p),
                    ]),
                    'Probe-compare.csv'
                  )
                }
              >
                导出对比 CSV
              </button>
            </>
          )}
          <details open={!ref}>
            <summary>以本轮为基准，开始对比</summary>
            <p>
              保留原工程，以每个有效步骤的末次记录作为参考。未设标准的数值仅作对比。
              {p.board.demo ? '演示板含模拟数据。' : ''}
            </p>
            <label>
              待测板编号
              <input maxLength={48} value={next} onChange={(e) => serial(e.target.value)} />
            </label>
            <label className="shareToggle">
              <input type="checkbox" checked={verified} onChange={(e) => check(e.target.checked)} />
              已核实基准板状态、版次与测量条件一致
            </label>
            <button
              className="primary"
              disabled={!valid || !verified || !next.trim() || next.trim() === setup.serial.trim()}
              onClick={clone}
            >
              新建对比轮次
            </button>
          </details>
        </>
      ) : (
        <>
          <h3>记录维修 · {step?.point.ref || p.board.name}</h3>
          <input
            aria-label="故障现象"
            placeholder="故障现象"
            maxLength={220}
            value={issue}
            onChange={(e) => describe(e.target.value)}
          />
          <textarea
            aria-label="处置与依据"
            placeholder="检查记录、处置与复测依据"
            rows={3}
            maxLength={1500}
            value={action}
            onChange={(e) => repair(e.target.value)}
          />
          <div className="flowBar">
            <select aria-label="维修状态" value={state} onChange={(e) => status(e.target.value)}>
              {['待复测', '已复现', '复测通过', '未解决'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <button
              className="primary compact"
              disabled={!issue.trim() || !action.trim()}
              onClick={() => {
                const r: Repair = {
                  when: new Date().toISOString(),
                  issue,
                  action,
                  state,
                  point: step?.point.ref || '',
                  serial: p.conditions?.serial || '',
                }
                update({ ...p, repairs: [r, ...(p.repairs || [])] })
                describe('')
                repair('')
                set('')
              }}
            >
              保存记录
            </button>
          </div>
          <input
            placeholder="搜索本机各工程的维修记录"
            aria-label="检索故障"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          {cases.map((r, i) => (
            <details key={i}>
              <summary>
                {r.point} · {r.issue} · {r.state}
              </summary>
              <p>
                {r.name} · {r.serial} · {new Date(r.when).toLocaleString()}
              </p>
              <p>{r.action}</p>
            </details>
          ))}
          {!cases.length && <small>暂无匹配记录</small>}
        </>
      )}
      {error && <p role="status">{error}</p>}
    </section>
  )
}
