# PCB 与原理图导入

## 试用

在 Probe 中选择 [Pulse.zip](../examples/Pulse.zip)，也可以同时选择 [Pulse.kicad_pcb](../examples/Pulse.kicad_pcb) 和 [Pulse.kicad_sch](../examples/Pulse.kicad_sch)。二者应显示相同结果。

Pulse 是为导入测试编写的虚构简化设计，器件与引脚经过简化，仅用于软件测试，不能据此制板、接线或上电。它包含 60 × 36 mm 的矩形板框、15 个匹配位号、8 个网络、40 段表层走线。五个测试点依次为 TP1（GND）、TP2（5V_IN）、TP3（3V3）、TP4（NRST）和 TP5（TX）。未使用真实项目资料。

## 支持范围

| 设计工具 | 推荐输入 | 当前能力 |
| --- | --- | --- |
| [KiCad](https://dev-docs.kicad.org/en/file-formats/) | 一份 `.kicad_pcb`，另选同项目 `.kicad_sch` 图纸 | 读取 6 及以后常用 S 表达式字段、封装、焊盘、网络、表层直线走线、位号和器件值。可用[导出插件](../plugins/kicad/README.md) |
| 嘉立创EDA 标准版 | 各自导出的 [PCB 源文件](https://docs.easyeda.com/en/DocumentFormat/3-EasyEDA-PCB-File-Format/)和[原理图源文件](https://docs.easyeda.com/en/DocumentFormat/2-EasyEDA-Schematic-File-Format/) `.json` | 识别包含 `head` 与 `shape` 的单文档和含有多张图纸的 schematics 数组，读取常用 LIB、PAD、TRACK 及标注 |
| [嘉立创EDA 专业版 v2](https://dev-docs.kicad.org/en/import-formats/easyeda/) | 单板 `.epro` 归档，内含 .epcb、.efoo 和可选的 .esch | 实验性支持 JSON 行记录、正反面封装和焊盘网络映射 |
| [嘉立创EDA 专业版 v3](https://prodocs.easyeda.com/cn/api/guide/cli.html) | 从文件夹工程选中 `pcb/*.epcb2` 及对应的 `sch/**/*.esch2`，也可直接选择单板 .epro2 归档或 .epru 文件 | 实验性支持多文档、内嵌封装、正反面器件、常用焊盘和 PAD_NET 映射 |

单次导入限同一格式的一块板。上述源文件可使用普通 ZIP 传递。不要把整个工作区打包进去。设计源文件总大小和压缩后大小分别限制为 32 MiB，最多读取 512 个设计文件。只在内存中处理，不解压到工作目录，不访问工程中的链接。每次最多选择 64 个独立上传文件。

## 引脚表与资料

Allegro 或其他工具可先导出 PCB 引脚坐标并整理为单独的 CSV 或 TSV。列为 `RefDes,Pin,Net,X,Y,Side,Value,Width,Height`，前五列必填，X 向右、Y 向下，单位 mm。Side 可取 top 或 bottom。未解析原生 BRD / DSN。板框与器件外形从引脚估算。

「电路 → 器件与资料」单独导入 BOM 表，列为 `RefDes,MPN,Manufacturer,Package`，后两列选填。支持含位号的 OrCAD 导出表，位号和料号需映射至上述字段。导入同名资料或新的 BOM 将更新当前工程。文字版 PDF 限 600 页、200 万字，扫描件需先 OCR。仅导入可信文件。

## 读图边界

- PCB 提供焊盘位置和网络。原理图按位号关联器件值和图纸名，KiCad 另支持简化的图纸坐标与线段浏览。其余输入展示图纸索引。没有从线段推导独立网表。多单元器件、复用图纸、变体及同名位号请在原工具中复核。
- 坐标单位为 mm，原点为板框外接矩形左上角，X 向右、Y 向下。角度顺时针为正。底层位置同样按顶视坐标记录。板框和封装轮廓取近似范围，缺少板框时按器件估算，未读取的曲线、敷铜、过孔及阻焊等细节不能用于判断可接触性。
- 焊盘按外层铜层区分正反面。同一器件的双面触点可在相同坐标对应不同网络。多层通孔只标示一个首选面，默认跟随封装所在面。请先确认实物阻焊、焊接和可接触性。旧版已保存工程缺少焊盘面别时，请重新导入源文件。
- 专业版底层封装会先对局部 Y 坐标取反，再按封装角度旋转。请用已知引脚复核正反面和方向。异形焊盘、缺少封装模板或封装映射的项目可能缺少测点。请核对导入警告。暂不直接解析 `.eprj` 数据库和 `.eprj3` 索引。
- 模块标签基于位号、器件型号关键词及网络名，供定位参考。请在原设计中确认电气连接、参考点和测量条件。解析器不会从网络名猜测合格区间。
- 验证用例覆盖原创 KiCad 样例及自建标准版、专业版最小记录。另以 KiCad 的 [ecc83-pp](https://gitlab.com/kicad/code/kicad/-/tree/10.0.0/demos/ecc83) 及其 [EasyEDA](https://gitlab.com/kicad/code/kicad/-/tree/master/qa/data/pcbnew/plugins/easyeda) 和 [EasyEDA Pro](https://gitlab.com/kicad/code/kicad/-/tree/master/qa/data/pcbnew/plugins/easyedapro) 测试数据抽查过导入，外部工程不随本仓库分发。尚未在真实 EDA 编辑器中执行往返验证，完整设计的版本差异可能需要额外适配。

## 开发验证

```sh
python -B -m unittest discover -s tests -p "test_eda*.py" -v
```
