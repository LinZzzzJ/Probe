# 从 KiCad 导出到 Probe

[probe_export.py](probe_export.py) 可以作为 KiCad PCB 编辑器的操作插件运行，也可以独立运行。它只读取已保存的文件，在本地新建 ZIP，不向网络发送内容。

## 菜单导出

1. 在 PCB 编辑器的 Python 控制台中执行 `import pcbnew` 和 `print(pcbnew.PLUGIN_DIRECTORIES_SEARCH)`，找到当前用户的插件目录。也可使用偏好设置里操作插件页的「打开插件目录」。
2. 在该目录中放入 `probe_export.py`。刷新插件列表或重启 PCB 编辑器。
3. 保存原理图和 PCB。打开 PCB 后，选择「工具 → 外部插件 → 导出到 Probe」。
4. 复核确认窗口列出的文件，选择一个新的 ZIP 文件名。在 Probe 中导入生成的文件。

插件面向提供 `pcbnew.ActionPlugin` 和 `wx` 的桌面版。该接口属于 [KiCad 旧版 SWIG 绑定](https://dev-docs.kicad.org/en/apis-and-binding/pcbnew/)，从第 9 版起弃用，第 11 版移除。缺少这些绑定时，可直接在 Probe 导入原文件或使用下方工具。测试覆盖了菜单注册、对话框和导出流程的替身，尚未验证真实 KiCad 图形界面。

## 命令行导出

在仓库根目录运行，示例以 Python 3.12 为准。

```sh
python plugins/kicad/probe_export.py examples/Pulse.kicad_pcb -o Pulse.probe.zip
```

工具会自动附带同目录的同名 `.kicad_sch`。如有其他图纸，每份单独使用一次 `-s`。

```sh
python plugins/kicad/probe_export.py Board.kicad_pcb -s Power.kicad_sch -s Motor.kicad_sch
```

未传 `-o` 时在 PCB 旁生成 `Board.probe.zip`。已有文件会保留，请为再次导出指定新文件名。

为防止意外附带其他设计，工具不扫描目录、不自动读取分层图纸引用，也不保存编辑器内未落盘的修改。压缩包只有原始设计文件及其文件名，可能含有作者、元件库路径、设计备注等信息。分享前请自行核对内容。
