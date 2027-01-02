# Probe 2.0.0-rc.1 · 空间工作台

在 Windows x64 上双击本分支根目录的 Probe.exe。使用和 1.1.0 相同的 WebView2 配置、8740 端口和 IndexedDB；浏览器版仍按访问地址单独存储。升级前可以从「工程首页 → 备份与恢复」导出 .probe。关闭新版后可以从 1.1.0 的完整目录重新启动旧版。

## 两个视图，一个工程

- 默认工作台支持图层、焊盘拾取、机械模型、测量记录和完整的引导、仪器及报告操作。仪表里的曲线按近期标量读数自动缩放，模拟读数使用现有示例序列。曲线高度不代表容差；以刻度和数值判定为准。
- 工程概览、报告摘要、步骤重排、元件清单、主题、读数来源、AI 提问与模型配置使用 QML 原生面板。仪器面板可按需读取 openEXP 能力清单，不连接实机。AI 请求与本地业务判定沿用现有服务；详细引导流程、仪器型号/通道和执行、波形文件、机械对齐及报告导出仍交给对应工作流。
- 有板框时，Windows 顶栏的「空间」（立方体图标）打开独立的 Qt Quick 3D 窗口。拖动旋转，滚轮缩放，用底部的 3D / 2D、正面 / 背面、复位和专注控制视角。F 切换专注，Esc 退出专注或返回工作台。
- 左栏选择步骤相当于在主工作台选择该步骤，沿用原有序列暂停、清除待录入值等规则。主窗口正在定位、执行操作或打开对话框时，回主窗口完成当前任务再切换。顶部按钮返回相应业务面板。点击「返回工作台」关闭空间窗口，单独关闭它不会退出主程序。
- 空间视图是定位辅助，显示近似矩形板框、顶底面贴图和每面最多 6000 个近似元件实体，未叠加机械结构、照片或实时相机。请在主工作台核对遮挡、接线、异面测点及仪器状态。新窗口不会自行采集、操作硬件或写入记录。
- Qt 通过宿主进程的标准管道接收板卡、步骤和读数快照。主窗口保留工程状态和原有确认步骤。Qt 不可用时可继续使用工作台；浏览器版不需要 Qt。

## 从源码构建与复核

按 [Windows 构建文档](portable.md) 准备前端与 .NET Framework 编译器。在 Windows 的源码根目录执行：

```powershell
npm ci
npm run build
python -B packaging/build_native.py
python -B packaging/build_portable.py --desktop
python -B packaging/build_checkout.py
python -B packaging/check_checkout.py
```

桌面包从固定 SHA-256 的 PySide6 Essentials、Addons 和 Shiboken6 6.12.1 Windows x64 轮子选取运行库。首次构建需下载；缓存就绪后前两条 Python 构建命令可加 --offline。Qt 仅由随包的 Python 启动，不安装到自选解释器。许可证及来源见空间目录中的 NOTICE.md。修改 lens.frag 后使用同版本 qsb.exe --qt6 -o spatial/lens.qsb spatial/lens.frag 重新生成着色器。

check_checkout.py 使用独立测试配置和 8746 端口，分别以内置及临时 Python 环境启动。验证示例板 TP3 / TP1 传入 Qt，再从 Qt 请求切换至复位信号，最后检查退出后端口已释放。普通 --smoke 只检查原工作台，以免在自动更新期间弹出测试窗口。
