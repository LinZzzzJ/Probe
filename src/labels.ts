import type { Step } from './model'

// Keep IDs and titles used for history and backtracking intact, even in older projects.
const demoLabels: Record<string, [string, string]> = {
  上电前检查: ['上电前检查', '断电并确认放电后，测输入端对地电阻。'],
  '5V 输入电压': ['5 V 输入', '正常供电，测 USB 输入端。'],
  '3.3V 电源测试': ['3.3 V 电源', 'U2 稳压输出'],
  复位信号: ['复位信号', '松开复位键，测 NRST 电平。'],
  系统时钟: ['系统时钟', '先开启 MCO 输出。'],
  'UART 空闲电平': ['UART 空闲电平', '暂停发送，测 TX 高电平。'],
  'I²C 上拉电压': ['I²C 上拉电压', '总线空闲时测 SDA。'],
  指示灯控制: ['指示灯控制', '指示灯常亮时测使能端。'],
}
export const stepTitle = (s: Step) =>
  s.sample !== undefined ? (demoLabels[s.title]?.[0] ?? s.title) : s.title
export const stepNote = (s: Step) => (s.sample !== undefined ? (demoLabels[s.title]?.[1] ?? s.note) : s.note)
export const groupTitle = (name: string) =>
  (({ 电源系统: '电源', 主控系统: '主控', 通信接口: '通信', 外设电路: '外设' }) as Record<string, string>)[
    name
  ] ?? name
