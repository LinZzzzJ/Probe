# openEXP 仪器管理中心

打开「仪器 → 型号库」读取本机 openEXP 的通用型号、通道、参数范围和专用工作块。使用包含 bench_profiles、native_operations、operation_index 和 experiment_model 的版本。型号和动作数量随本机 SDK 变化。相同型号下分别列出 VISA 和专用操作。未注册的 BDM_36F2E、BDM_36F8 属于上游占位型号。仪器管理中心不安装驱动。

## 联动调试

在「我的仪器」选择操作，在「联动调试」编辑参数与顺序。新计划默认为离线演练。演练通过 SDK 的预览与草稿校验，返回的是合成读数，不代表现场状态。实机计划按次确认，预览 5 分钟有效。请确认所有设备的功能、量程、保护、接线与负载。敏感操作需再次输入确认文字。请求停止只阻止后续执行，无法撤销已经执行的设置，也不会自动关闭输出。

通用 VISA 工作块由 openEXP 按型号确认参数与命令，并在本轮复用连接。专用同类驱动每轮限一个实例，不能在同一地址混用专用和通用驱动。专用 DPA932A 实际目标是 DP932A，使用 USB。DG5251 走独立的身份、正弦波和输出接口。板卡、串口和时钟设备需人工核对身份。UDP 仅用于授权的本机实验数据，地址格式为 接口编号@目的IPv4:端口，需要本机 Wireshark dumpcap。文件工作块写入用户目录 Probe/Runs 下本轮的独立目录。多个程序或不同本地服务之间不共享占用锁。

计划上限 32 台、128 步。遇到通信错误、校验错误或数值超限会停止后续步骤。保存到本机的地址和参数与工程备份分开。导出运行记录包含仪器地址，请保留在受控环境。

## 单点读数

Probe 将一次已确认的测量交给本机 openEXP，复用其多品牌仪器工作块。openEXP 负责检查 VISA 地址、管理会话、核验厂商与型号、检查万用表面板功能、发送查询、解析数值和释放连接。Probe 不包含仪器驱动或任意命令入口。

## 使用方法

1. 在使用仪表的操作系统中启动 Probe。Windows 的 USB 或 GPIB 设备优先从 Windows 启动。打开「仪器设置」后，“openEXP 已就绪”表示能加载查询模块，尚未连接仪器。
2. 释放其他软件对该台仪表的占用。选择型号，填写完整 VISA 地址，可用格式包括 `USB…::INSTR`、`GPIB0::12::INSTR` 或 `TCPIP0::192.0.2.1::inst0::INSTR`。示例地址仅用于说明格式。
3. 对照当前步骤，先在仪器面板设置对应功能，确认仪表、测点及接线后再发起一次测量。仪表只能提供读数，无法核验表笔落点。每次需要重新确认。
4. 返回的单位为伏、赫兹或欧姆。如果界面使用毫伏、兆赫或千欧，按界面所示单位换算。若身份或万用表模式不符，工作块在测量前停止。不自动重试，不用模拟数值替代。

| RIGOL DM3068、DM3058、DM3058E | 面板功能 | Probe 字段 | 返回单位 |
| --- | --- | --- | --- |
| 直流电压 | DCV | `dc_voltage` | V |
| 二线电阻 | 2WR | `resistance` | Ω |
| 频率 | FREQ | `frequency` | Hz |

| RIGOL DS1054Z、DS1104Z、DS1074Z | 可选通道 | Probe 字段 | 返回单位 |
| --- | --- | --- | --- |
| 频率 | CH1 至 CH4 | `frequency` | Hz |
| 电压峰峰值 | CH1 至 CH4 | `peak_to_peak` | V |

示波器读数来自所选通道的当前测量结果，只返回一个数值，不会传输波形或触发一次新采集。请先在面板核对通道、探头倍率、耦合、触发与当前采集状态。若示波器已停止，读数可能来自之前的采集，Probe 无法自动确认读数的新鲜度。每次测量都会核验设备身份，再查询指定通道及测量项。

`status()` 中各型号的 `kind` 为 `meter` 或 `scope`，`channels` 分别为 1、4。`measure()` 要求传入 `model`、`resource`、`quantity` 和布尔值 `confirmed: true`。只有示波器必须额外传入 `channel` 整数 1 至 4，结果中会回传同一通道号。仪表类型、通道和测量项不匹配时在建立连接前拒绝请求。

桥接不发送切换功能、设置量程、开关电源或复位指令。万用表的三项查询均带面板功能检查，仍须确认，因为查询可能触发测量、影响旧读数或使面板进入远程状态。出现超时请先核对仪器当前状态。Probe 内部同一时刻只允许一笔测量，不能代替其他进程的设备占用管理。

## 本机配置

以本地 openEXP 的已配置源码树为准，需要 `source/code/detector_gui/bench_blocks.py` 和 `bench_profiles.py`，以及 openEXP 的 Python 3.12 环境和依赖 NumPy、PyVISA、pyserial。读取硬件还需要对应操作系统的 VISA 后端和设备驱动。无需打开 openEXP 图形界面。

可在启动 Probe 前给当前终端设置环境变量。只指向自己核实过的源码及解释器。已设置 `PROBE_OPENEXP_ROOT` 时，会忽略本地 JSON，默认使用该源码库下的 `source/.venv`。

```powershell
$env:PROBE_OPENEXP_ROOT = 'D:\work\openEXP'
$env:PROBE_OPENEXP_PYTHON = 'D:\work\openEXP\source\.venv\Scripts\python.exe'
```

Linux 或 WSL 可在启动前设置相应路径。

```sh
export PROBE_OPENEXP_ROOT="$HOME/projects/openEXP"
export PROBE_OPENEXP_PYTHON="$HOME/projects/openEXP/source/.venv/bin/python"
```

也可只在 Probe 根目录保存一份 `.openexp.local.json`。该文件已从 Git 排除，不应随工程材料导入或共享。两种系统可以使用同一份源码，分别指定本机解释器。路径均为绝对路径。

```json
{
  "windows": { "root": "D:/work/openEXP" },
  "linux": { "root": "/mnt/d/work/openEXP", "python": "/home/me/.venvs/openexp/bin/python" }
}
```

## 离线核验

在 Probe 根目录运行 `python -B -c "from server.instruments import status; print(status())"` 可检查 Python 环境和可用测量列表。该检查不扫描 VISA、不开启设备连接，也不能证明实际硬件可用。

以下测试用模拟传输替换 VISA，实际执行 openEXP 的工作块。需要在已配置好路径的机器上，用 openEXP 环境运行。PowerShell 示例沿用上方设置的变量。

```powershell
$env:PROBE_TEST_OPENEXP = '1'
& $env:PROBE_OPENEXP_PYTHON -B -m unittest discover -s tests -p test_instruments.py -v
Remove-Item Env:PROBE_TEST_OPENEXP
```

```sh
PROBE_TEST_OPENEXP=1 "$PROBE_OPENEXP_PYTHON" -B -m unittest discover -s tests -p test_instruments.py -v
```

核验范围包括三款万用表的九种查询组合、三款示波器的二十四种通道与测量项组合、地址拒绝、型号不符、面板模式不符、无效值和连接释放。未验证真实硬件、固件兼容性、测量准确度和跨机部署。

## 波形工作台

可固定一份窗口内参考波形，再导入下一份采样进行非同步比较。比较峰峰值、RMS 前请核实采样与探头设置。去均值 RMS 根据所有样本计算。中点以上的时间按线性插值统计，仅在检测到周期时显示。越界窗口由用户给定，显示首末越界样本与峰值，最多标注前 80 段。UART 支持高电平空闲、8N1、等间隔采样和指定阈值。AI 复核只附带勾选的摘要，未经用户选择不携带同测点仪器记录。


通过仪器设置进入，或按 Ctrl+K 搜索波形。MSO54 和 MSO64 通过本机 openEXP 的 read_waveform 读取当前缓存。按次确认，验证厂商、型号、通道、记录长度与时间轴，再保留最新一份原始采样。该操作会清理通信缓冲并改变传输编码、字节数和数据源。前面的查询限制仅适用于 RIGOL 标量通道。硬件接入需要现场验证。

CSV 可选表头 time_s,voltage_v，单位为秒和伏。图形缩放使用区间峰值，统计使用全部原始点。频率按带回差的中点上升沿估算，至少三个周期，每周期至少五点，采样间隔变化低于 1%，周期偏差小于 8%。不保证排除混叠或识别调制信号。AI 可选附带统计摘要，原始样本不发送。
