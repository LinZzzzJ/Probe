import { componentLocation, measures, pointName, type Board, type Point, type Step } from './model'
import { stepTitle } from './labels'

export type Destination =
  | { kind: 'step'; index: number }
  | { kind: 'pad' | 'part'; point: Point }
  | {
      kind: 'command'
      panel:
        | 'home'
        | 'bench'
        | 'roster'
        | 'memory'
        | 'faultTree'
        | 'coach'
        | 'specs'
        | 'atlas'
        | 'usage'
        | 'sequence'
        | 'quality'
        | 'wave'
        | 'research'
        | 'topology'
        | 'library'
        | 'sheet'
        | 'photo'
        | 'preferences'
        | 'projects'
        | 'report'
        | 'explore'
        | 'device'
        | 'ai'
        | 'settings'
        | 'mechanical'
    }
export type Match = { title: string; note: string; target: Destination; keys: string[] }
const clean = (text: string) => text.normalize('NFKC').toLowerCase().trim()

function item(title: string, note: string, target: Destination, ...tags: string[]): Match {
  return { title, note, target, keys: [title, ...tags, note].map(clean) }
}

export function buildIndex(board: Board, steps: Step[], pins: Point[]) {
  const rows: Match[] = steps.map((s, index) =>
    item(
      stepTitle(s),
      pointName(s.point),
      { kind: 'step', index },
      s.point.ref,
      s.point.net,
      s.title,
      s.group,
      measures[s.quantity].label
    )
  )
  const actions: Match[] = [
    item(
      '仪器管理中心',
      'openEXP 型号、操作与联动',
      { kind: 'command', panel: 'bench' },
      '设备 示波器 电源 负载 调试'
    ),
    item('模型分工', '为不同任务选择服务', { kind: 'command', panel: 'roster' }, '模型 分工 视觉'),
    item('工程记忆', '历史排查与团队案例', { kind: 'command', panel: 'memory' }, '记忆 案例 检索'),
    item('故障树', '比较异常解释与反例', { kind: 'command', panel: 'faultTree' }, '假设 故障树 排查'),
    item('AI 工程师', '输入目标，逐步调试', { kind: 'command', panel: 'coach' }, '新手 带我调试 向导 排查'),
    item(
      '手册参数',
      '核验原文和设计判据',
      { kind: 'command', panel: 'specs' },
      '资料 引脚 手册 规格 datasheet'
    ),
    item('电路图谱', '器件引脚与测试覆盖', { kind: 'command', panel: 'atlas' }, '芯片 拓扑 启动条件 关系'),
    item('AI 用量', '调用记录与费用', { kind: 'command', panel: 'usage' }, 'token 成本 费用 使用情况'),
    item('测试序列', '自动化与批量判定', { kind: 'command', panel: 'sequence' }, '自动化 CSV 测试序列'),
    item('良品对比与故障库', '工况与维修记录', { kind: 'command', panel: 'quality' }, '基准 维修 报告'),
    item('波形工作台', '原始采样与双游标', { kind: 'command', panel: 'wave' }, 'MSO 示波器 波形 CSV'),
    item('工程分析', '证据与测试顺序', { kind: 'command', panel: 'research' }, 'AI 诊断 分析 测试规划'),
    item('系统拓扑', '电源与模块', { kind: 'command', panel: 'topology' }, '电源树 依赖 模块'),
    item('器件与资料', 'BOM 与手册', { kind: 'command', panel: 'library' }, 'PDF BOM 器件库'),
    item('原理图', '图页与 PCB 联动', { kind: 'command', panel: 'sheet' }, 'schematic'),
    item('实物对齐', '照片与测点', { kind: 'command', panel: 'photo' }, '照片'),
    item('工程首页', '最近使用', { kind: 'command', panel: 'home' }, 'home'),
    item('设置', '外观与布局', { kind: 'command', panel: 'preferences' }, 'settings'),
    item('导入工程', '切换工程', { kind: 'command', panel: 'projects' }, 'open', 'import'),
    item('仪器设置', '选择读数来源', { kind: 'command', panel: 'device' }, 'openEXP', '手动', '模拟', '设备'),
    item('调试报告', '记录与导出', { kind: 'command', panel: 'report' }, 'CSV', 'PDF'),
    item('测量分析', '本地判定与模型建议', { kind: 'command', panel: 'ai' }, '故障'),
    item('电路浏览', '按模块查找', { kind: 'command', panel: 'explore' }, 'PCB'),
    item('机械结构', '加载与对齐', { kind: 'command', panel: 'mechanical' }, 'STEP', 'STL'),
    item('模型设置', '服务与密钥', { kind: 'command', panel: 'settings' }, 'API', 'AI'),
  ]
  rows.push(...actions)
  const side = (pt: Point) => (pt.side === 'top' ? '正面' : '背面')
  for (const p of pins) {
    // The demo IC pin coordinates represent the package center, not real pads.
    if (board.demo && p.ref.includes('.')) continue
    rows.push(item(p.ref, p.net + ' · ' + side(p), { kind: 'pad', point: p }, p.net))
  }
  for (const c of board.components) {
    if (c.pads.length === 1 && c.pads[0].net && /^TP|^TEST/i.test(c.ref)) continue
    const point = componentLocation(c)
    rows.push(
      item(
        c.ref,
        [c.value, side(point)].filter(Boolean).join(' · '),
        { kind: 'part', point },
        c.value,
        c.module
      )
    )
  }
  return { rows, actions }
}
export function findMatches(index: ReturnType<typeof buildIndex>, query: string, limit = 40) {
  const q = clean(query)
  if (!q) return index.actions
  const terms = q.split(/\s+/)
  // Bounded buckets keep even a common power net from crowding out exact hits.
  const buckets: Match[][] = [[], [], [], []]
  for (const row of index.rows) {
    const keys = row.keys
    if (!terms.every((term) => keys.some((k) => k.includes(term)))) continue
    const score = terms.includes(keys[0]) ? 0 : keys.includes(q) ? 1 : keys[0].startsWith(q) ? 2 : 3
    if (buckets[score].length < limit) buckets[score].push(row)
  }
  return buckets.flat().slice(0, limit)
}
