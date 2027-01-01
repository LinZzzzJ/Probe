# Probe · Windows x64 便携版

## 第一次打开

从发布页下载 `Probe-<版本>-windows-x64.zip`。在 Windows 资源管理器中选择“全部解压”，然后双击 `Probe\Probe.cmd`。工作台使用本地 Python 运行服务，优先在 Edge 或 Chrome 的独立窗口打开，也可以直接访问 [本机工作台](http://127.0.0.1:8739/)。请保留命令行窗口，结束时回到该窗口按 Ctrl+C。

双击同一目录的 `CreateShortcut.cmd`，可以生成带图标的 `Probe.lnk`。它指向当前目录的 `Probe.cmd`，不在桌面或开始菜单添加项目。移动文件夹后再次运行该命令即可更新路径。快捷方式包含本机路径，发布包中仅提供生成工具。

使用快捷方式时，服务窗口会最小化到任务栏。需要查看日志或退出时，从任务栏还原它。升级后请在新版目录重新生成快捷方式。

启动动画约 2 秒，可点击画面或按 Esc 跳过。恢复较大的工程或结构模型时，底部会提示当前步骤。启用系统的减弱动态效果会关闭自动播放。点工作台左上角的蓝色图标可主动重播，当前测点和读数记录会保留。

示例和手动模式不需要额外安装 Python、Node.js 或 EDA。查看 [工程导入](import.md)、[结构检查](mechanical.md)、[AI 配置](ai.md) 和 [openEXP 接入](openexp.md)。使用真实仪器需另行安装并配置可信的 openEXP 源码环境、VISA 后端和设备驱动。请勿用便携版自带的 Python 代替 openEXP 独立运行环境。

- 如果页面未打开，请查看命令行窗口的报错。默认端口被其他应用占用时，可以在解压后的 Probe 文件夹中打开 PowerShell，执行 `.\runtime\python.exe -I -B .\run.py --desktop --port 8740`。
- 如果误在压缩包预览中直接双击了启动器，请先完整解压，保留 `runtime`、`dist`、`server` 等子目录的相对路径。
- 更新到新版时，先退出旧版并解压到新目录。请单独备份项目和本机设置，不要将自己的密钥、仪器配置或真实工程放入公开压缩包。

## 从源码构建

在 Windows 或 Linux 的完整源码目录中执行。构建机需 Python 3.11 或以上版本及兼容 Vite 的 Node.js。以下命令中，若系统只提供 `python3`，请用它替换 `python`。

```sh
npm ci
npm run build
python -B packaging/build_portable.py
```

脚本从 `package.json` 读取版本，在 `.tools/pack/` 写出 ZIP 和对应的 `.zip.sha256`。校验文件可用 `sha256sum -c`，Windows 下可以用 `Get-FileHash <文件路径> -Algorithm SHA256` 并对比结果。发布时只选择最终 ZIP 和校验文件。

嵌入解释器为 [Python 3.14.11 Windows embeddable package (64-bit)](https://www.python.org/downloads/release/python-31411/)。二进制 OLE 文档解析使用 [olefile 0.47](https://pypi.org/project/olefile/0.47/)。首次执行会从 python.org 和 PyPI 文件站获取这两份固定文件，后续复用缓存。两种方式均会验证脚本中固定的 SHA-256。Python 运行时保留隔离模式，仅在 `python314._pth` 中额外加入上级应用目录。Python 和 olefile 的许可位于 `runtime/LICENSE.txt` 和 `runtime/olefile/LICENSE.txt`，前端依赖许可位于 `licenses/`。

```sh
python -B packaging/build_portable.py --runtime-only
python -B packaging/build_portable.py --offline
```

第一条命令只准备本机检查用的嵌入解释器。第二条命令用已生成的 `dist`、依赖许可证和已缓存的两份上游文件离线构建。脚本不会复用解压后的运行时目录。相同源码、前端产物、上游依赖及 Python/zlib 版本会使用固定顺序和时间戳生成 ZIP。

发布前请解压到新的文件夹，在 Windows 上用解压出来的解释器运行下方离线检查。将第一段路径替换为实际解压位置。检查只用临时本机端口验证页面、示例和工程解析，不打开图形界面，不连接设备或模型服务。

```powershell
& ".\Probe\runtime\python.exe" -I -B .\packaging\smoke.py
```

第三方源代码参考 [occt-import-js](https://github.com/kovacsv/occt-import-js) 和 [Open CASCADE Technology](https://github.com/Open-Cascade-SAS/OCCT)。结构解析的 WASM 文件作为独立资源随包提供。若需替换，可在源码依赖目录中更换兼容版本的 JS 和 WASM，重新执行前端构建与上述打包命令。
