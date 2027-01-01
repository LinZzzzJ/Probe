# Probe · Windows x64 便携版

## 独立窗口与按用户安装

完整解压后双击 `Probe.exe`。此入口使用 .NET Framework、WebView2 和内置 Python，绑定本机 8740 端口。退出窗口时会停止它启动的服务。使用前请核对发布页校验值，程序未签名。使用包内的 `Install.exe` 可选择将文件复制到 `%LOCALAPPDATA%\Probe\app\版本号`。它核对文件清单，保留旧版本，不创建桌面快捷方式。在偏好设置点「检查更新」才会访问 GitHub 的公开发布信息。选择下载后校验发布资产的 SHA-256 和长度，存入用户目录下的 Downloads。不会运行安装程序或覆盖同名文件。也可以从「查看发布版本」下载。退出程序后可单独移除不再需要的版本目录。

工作台数据保存在独立的 `%LOCALAPPDATA%\Probe\WebView` 配置中。要从浏览器迁移，用新版 `Probe.cmd` 的同一浏览器和端口打开原工程，点击工程名 → 备份与恢复 → 导出 .probe。在独立窗口导入后核对测点、记录与附件。备份包含解析后的工程、板卡记录、资料摘录、原照片和结构文件。它不包含原始 EDA 文件、模型配置或凭据。请另外保存原设计。每次恢复都会生成新工程，已有测量记录保留来源，仪器需重新配置。校验值只用于发现损坏，请只使用可信备份。每个工程可手动创建一个本机恢复点，并在测量记录、波形或计划变动时自动保留一份改动前的工程。两类恢复点互相独立，删除原工程会一并清除。空间不足时优先保存当前工程。

## 浏览器窗口

从发布页下载 `Probe-<版本>-windows-x64.zip`。在 Windows 资源管理器中选择“全部解压”，然后双击 `Probe\Probe.cmd`。工作台使用本地 Python 运行服务，优先在 Edge 或 Chrome 的独立窗口打开，也可以直接访问 [本机工作台](http://127.0.0.1:8739/)。请保留命令行窗口，结束时回到该窗口按 Ctrl+C。

双击同一目录的 `CreateShortcut.cmd`，可以生成带图标的 `Probe.lnk`。它指向当前目录的 `Probe.cmd`，不在桌面或开始菜单添加项目。移动文件夹后再次运行该命令即可更新路径。快捷方式包含本机路径，发布包中仅提供生成工具。

使用快捷方式时，服务窗口会最小化到任务栏。需要查看日志或退出时，从任务栏还原它。升级后请在新版目录重新生成快捷方式。

启动动画约 2 秒，可点击画面或按 Esc 跳过。恢复较大的工程或结构模型时，底部会提示当前步骤。启用系统的减弱动态效果会关闭自动播放。点工作台左上角的蓝色图标可主动重播，当前测点和读数记录会保留。

示例和手动模式不需要额外安装 Python、Node.js 或 EDA。查看 [工程导入](import.md)、[结构检查](mechanical.md)、[AI 配置](ai.md) 和 [openEXP 接入](openexp.md)。使用真实仪器需另行安装并配置可信的 openEXP 源码环境、VISA 后端和设备驱动。请勿用便携版自带的 Python 代替 openEXP 独立运行环境。

- 如果页面未打开，请查看命令行窗口的报错。默认端口被其他应用占用时，可以在解压后的 Probe 文件夹中打开 PowerShell，执行 `.\runtime\python.exe -I -B .\run.py --desktop --port 8741`。
- 如果误在压缩包预览中直接双击了启动器，请先完整解压，保留 `runtime`、`dist`、`server` 等子目录的相对路径。
- 更新到新版时，先退出旧版并解压到新目录。请单独备份项目和本机设置，不要将自己的密钥、仪器配置或真实工程放入公开压缩包。

## 从源码构建

在 Windows 或 Linux 的完整源码目录中执行。构建机需 Python 3.11 或以上版本及兼容 Vite 的 Node.js。以下命令中，若系统只提供 `python3`，请用它替换 `python`。

```sh
npm ci
npm run build
python -B packaging/build_portable.py
```

如需包含两个 Windows 程序，在 Windows 环境准备 .NET Framework 4.8 编译器，完成前端构建后执行以下命令。使用固定版本的 WebView2 SDK，许可位于包内 licenses 目录。未编译桌面入口时，默认构建浏览器版本。

```powershell
python -B packaging/build_native.py
python -B packaging/build_portable.py --desktop
```

脚本从 `package.json` 读取版本，在 `.tools/pack/` 写出 ZIP 和对应的 `.zip.sha256`。校验文件可用 `sha256sum -c`，Windows 下可以用 `Get-FileHash <文件路径> -Algorithm SHA256` 并对比结果。发布时只选择最终 ZIP 和校验文件。

嵌入解释器为 [Python 3.14.11 Windows embeddable package (64-bit)](https://www.python.org/downloads/release/python-31411/)。二进制 OLE 文档解析使用 [olefile 0.47](https://pypi.org/project/olefile/0.47/)。PDF 文字提取使用 pypdf 7.4.2。首次执行会从 python.org 和 PyPI 文件站获取固定版本的依赖，后续复用缓存。两种方式均会验证脚本中固定的 SHA-256。Python 运行时保留隔离模式，仅在 `python314._pth` 中额外加入上级应用目录。Python 和 olefile 的许可位于 `runtime/LICENSE.txt` 和 `runtime/olefile/LICENSE.txt`，前端依赖许可位于 `licenses/`。

```sh
python -B packaging/build_portable.py --runtime-only
python -B packaging/build_portable.py --offline
```

第一条命令只准备本机检查用的嵌入解释器。第二条命令用已生成的 `dist`、依赖许可证和已缓存的上游依赖离线构建。脚本不会复用解压后的运行时目录。相同源码、前端产物、上游依赖及 Python/zlib 版本会使用固定顺序和时间戳生成 ZIP。

发布前请解压到新的文件夹，在 Windows 上用解压出来的解释器运行下方离线检查。将第一段路径替换为实际解压位置。检查只用临时本机端口验证页面、示例和工程解析，不打开图形界面，不连接设备或模型服务。

```powershell
& ".\Probe\runtime\python.exe" -I -B .\packaging\smoke.py
```

第三方源代码参考 [occt-import-js](https://github.com/kovacsv/occt-import-js) 和 [Open CASCADE Technology](https://github.com/Open-Cascade-SAS/OCCT)。结构解析的 WASM 文件作为独立资源随包提供。若需替换，可在源码依赖目录中更换兼容版本的 JS 和 WASM，重新执行前端构建与上述打包命令。
