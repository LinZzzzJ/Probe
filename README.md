# <img src="public/probe.png" width="48" height="48" align="absmiddle" alt="" /> Probe

**对着板子找测点，按设计要求核对读数。** Probe 是一款在本机运行的电路调试工作台。它把原理图位号、PCB 焊盘、测试条件和测量记录放在一起，适合初次调板、故障复查与重复验证。

[下载 Windows x64 便携版](https://github.com/LinZzzzJ/Probe/releases/latest) · [支持的板卡文件](docs/import.md) · [AD 与 IPC-2581](docs/altium.md) · [openEXP 接入](docs/openexp.md) · [自带 AI 服务](docs/ai.md)

## 第一次使用

完整解压发布页中的 `Probe-1.5.0-windows-x64.zip`，双击 `Probe.cmd`。工作台优先以 Edge 或 Chrome 独立窗口打开。保留本地服务窗口，退出时在其中按 Ctrl+C。浏览器入口为 [127.0.0.1:8739](http://127.0.0.1:8739/)。

如需 Windows 快捷方式，双击文件夹内的 `CreateShortcut.cmd`。生成的 `Probe.lnk` 使用 [Probe 图标](public/probe.svg)，只放在同一文件夹内。移动目录后可重新运行该命令。源码版本先执行下方构建步骤。

启动时信号沿 PCB 走线点亮 Probe 图标。按 Esc 或点击画面可跳过动画，点工作台左上角的蓝色图标可重播。开启系统的减弱动态效果后，工作台会跳过自动播放。用 `Probe.lnk` 启动时，服务窗口默认最小化。再次打开时会复用本机已经运行的 Probe 服务。

1. **试一次正常测量。** 首次打开是 STM32F407 演示板。前两步已有两条模拟记录。查看 TP3 和 TP1，选择「记录并继续」。上下限取自虚构的示例要求，不能套用到实物。
2. **模拟一次故障。** 点「设备 → 模拟仪表」，选择「3.3V 输出偏低」并应用。记录异常后回查 5V 输入，再返回原测点复测。
3. **换成自己的工程。** 点「导入工程」，多选一块 PCB 及配套图纸，或试用 [Pulse.zip](examples/Pulse.zip)。检查位号匹配、正反面、单位和导入提示。可用鼠标拖动旋转，Shift 加拖动平移，滚轮缩放。
4. **核对测试条件。** 系统按网络名、测试焊盘和模块提出候选步骤。点右上角的编辑按钮修改信号端、参考端、仪表类型、操作条件、判定范围和依据。无上下限时只记录为「待确认」。器件中心不能作为焊盘。
5. **记录并复测。** 支持手动录入或通过本机 openEXP 确认后读取一次。报告列出全部复测，按每步最新结果统计。可下载 CSV 或打印，开始新一轮会保留原工程。

## 能力与边界

| 方向 | 1.5.0 的实现 |
| --- | --- |
| 电路 | KiCad、嘉立创 EDA 标准版和部分专业版、常见 AD ASCII 与二进制、IPC-2581。CircuitStudio 兼容数据流为实验性支持。包含 [KiCad 导出插件与命令行工具](plugins/kicad/README.md)。 |
| 识别 | 以 PCB 网络为准，按位号与原理图关联。器件和模块使用规则分类。展示网络连接及近似封装，未还原原理图图形布局。真实工程自动列出最多 250 项候选，额外测点可手动添加。 |
| 机械 | [STEP、STP、STL](docs/mechanical.md) 可对齐、透明叠加和检查垂直遮挡。用示例板配合 [Lid.stl](examples/Lid.stl) 可以检查 TP3 的遮挡提示。板厚按 1.6 mm，需实物复核。 |
| 设备 | 通过独立安装的 openEXP 读取 RIGOL DM3068、DM3058、DM3058E 的直流电压、二线电阻、频率，以及 DS1054Z、DS1104Z、DS1074Z 的频率和峰峰值。示波器返回当前标量，未传输波形。 |
| AI | OpenAI 兼容 Chat Completions 和 Anthropic Messages，可填写基址、模型名与会话密钥。点击分析才发送当前问题和测量摘要。模型无仪器操作权限。 |

板卡显示和测点推荐用于辅助查找。操作前请根据原设计和实物确认板卡版本、隔离要求、接地方式、供电状态、仪器量程和探针位置。软件无法感知探头实际接触的位置，不会自动切换仪表功能或操作电源。

## 本地数据

工程、机械文件、步骤与测量记录保存在当前浏览器配置的 IndexedDB，按主机和端口隔离。换浏览器、换端口或清空站点数据后可能无法访问原记录，请保留原始工程并及时导出报告。AI 服务地址与模型名保存在本地，密钥只存放在当前窗口内存中。使用外部模型时请先确认能否向该服务提供当前步骤的摘要。

## 从源码启动

推荐 Node.js 22.17 或更新的兼容版本，Python 3.11 以上。打包版已带运行环境。仅 AD 二进制文档需要额外的 `olefile`。openEXP 的依赖由独立解释器加载。

```sh
npm ci
npm run build
python -m pip install -r requirements.txt
python -B run.py --desktop
```

在 WSL 中可使用 `python3`，去掉 `--desktop` 后从浏览器访问本地服务。开发时分两个终端启动 `python -B run.py --dev` 和 `npm run dev`。涉及 Windows 仪器驱动时请在 Windows 端启动 Python。

## 验证

```sh
npm test
npm run build
python -B -m unittest discover -s tests
python -B packaging/build_portable.py
```

[便携包构建与复核](docs/portable.md) · [版本记录](CHANGELOG.md)

常规测试不访问外部模型或真实仪器。装有 openEXP 的开发环境可开启[离线 SDK 验证](docs/openexp.md)，它使用实际工作块和模拟传输。实物验收与现场安全判断需独立进行。
