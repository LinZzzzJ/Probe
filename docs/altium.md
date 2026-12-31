# 导入 Altium 系列文档和 IPC-2581

请一次选择一块板。导入时可以一起选择多份原理图。文件只在本机内存解析，不读取清单引用的其他路径，不加载嵌入式对象或执行脚本。

| 文件 | 可读内容 |
| --- | --- |
| `.PcbDoc` | 管道符分隔的 ASCII 记录，或 OLE 容器中常见的 Board6、Components6、Nets6、Pads6、Texts6 及 Tracks6 数据流 |
| `.CSPcbDoc` | 尝试按 Altium 兼容数据流解析，尚缺独立 CircuitStudio 实板样本 |
| `.SchDoc` | ASCII 或 OLE FileHeader 的元件、位号和器件值，按唯一位号匹配 PCB |
| `.PrjPcb` | 可与实体文档同选。仅选项目清单无法读取板卡 |
| `.xml`、`.ipc2581` | UTF-8 单板 IPC-2581，支持毫米、微米、密耳或英寸的工程坐标 |

二进制文档需要运行 Probe 的 Python 环境安装 `olefile`，已验证版本为 0.47。只使用 ASCII 或 XML 时无需安装。若当前版本无法直接读取，可参考 [Altium 的 IPC-2581 导出说明](https://www.altium.com/documentation/altium-designer/preparing-for-manufacture/output-jobs/fabrication-data) 导出单板 XML。导入 XML 时请勿同时选择原 PCB 文件。

## 数据边界

- 解析范围依据 [KiCad 的 Altium 格式说明](https://dev-docs.kicad.org/en/import-formats/altium/index.html)。只展示外层直线走线、元件及可定位的焊盘。焊盘和板框按外接尺寸显示。曲线、内层、铺铜、开槽、过孔、阻焊开窗和完整原理图连线不在本次导入范围。
- IPC-2581 优先采用带 PinRef 的外层实物焊盘坐标。缺少实物坐标时，仅对顶层非镜像封装按引脚坐标与旋转补充测点。未知形状会用 0.5 mm 标记提示位置。逻辑网络和物理网络矛盾时拒绝导入。
- 原理图独立导入只提供元件清单。板上同一位号出现多次时不自动关联。机械结构、上电状态和电压容差需另行确认。
- 请核实板卡版本、视图方向、参考地、焊盘可接触性与网络用途，再使用候选测点。此视图不用于生产制板或验证净距。

## 复现与核验

在导入窗口同时选择 `examples/AltiumPulse.PcbDoc` 和 `examples/AltiumPulse.SchDoc`，预期关联 5 个位号和 3 条网络。也可单独选择 `examples/AltiumPulse.xml` 查看顶底层测点与旋转封装。两组示例为独立的最小解析样本，仅用于在 Probe 中验证导入。

在工程根目录运行 `python -B -m unittest discover -s tests -p test_altium.py -v`。离线测试覆盖 ASCII、模拟 OLE 数据流、原理图、XML 及无效输入。

另在 Windows 使用公开的 KiCad 回归样本进行过内存导入。[HiFive1.B01.PcbDoc](https://github.com/KiCad/kicad-source-mirror/tree/master/qa/data/pcbnew/plugins/altium/HiFive) 解析出 68.58 × 53.34 mm 板框、443 个焊盘及 78 个网络。[3_mpcie.SchDoc](https://github.com/KiCad/kicad-source-mirror/tree/master/qa/data/eeschema/plugins/altium/issue22908) 解析出 24 条位号记录。[testcase3-RevC-full.xml](https://github.com/KiCad/kicad-source-mirror/tree/master/qa/data/pcbnew/plugins/2581) 解析出 42 个器件、495 个焊盘和 261 个网络。以上是解析结果，尚未与实际电路板逐点比对。
