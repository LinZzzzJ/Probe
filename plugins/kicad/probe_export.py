"""Export a saved KiCad board and selected schematic sheets as a local Probe ZIP."""
from __future__ import annotations

import argparse
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def collect_files(board, sheets=()):
    board = Path(board)
    if board.suffix.lower() != ".kicad_pcb" or not board.is_file() or board.is_symlink():
        raise ValueError("请先将 PCB 保存为普通 .kicad_pcb 文件。")
    matching = board.with_suffix(".kicad_sch")
    paths = [board]
    if matching.is_file():
        paths.append(matching)
    for sheet in sheets:
        sheet = Path(sheet)
        if sheet not in paths:
            paths.append(sheet)
    if len(paths) > 512:
        raise ValueError("一次最多导出 512 个文件。")
    names = set()
    total = 0
    for path in paths:
        if path != board and (path.suffix.lower() != ".kicad_sch"
                              or path.is_symlink() or not path.is_file()):
            raise ValueError("附带图纸必须为普通 .kicad_sch 文件。")
        if path.name.casefold() in names:
            raise ValueError("存在重名图纸，请改名后再导出。")
        names.add(path.name.casefold())
        total += path.stat().st_size
    if total > 32 * 1024 * 1024:
        raise ValueError("设计文件合计超过 Probe 的 32 MiB 导入上限。")
    return paths


def export_project(board, output, sheets=()):
    sources = collect_files(board, sheets)
    output = Path(output)
    if output.suffix.lower() != ".zip":
        raise ValueError("导出文件需要 .zip 扩展名。")
    # Avoid embedding source paths, mtimes or unrelated project files.
    memory = BytesIO()
    with ZipFile(memory, "w", ZIP_DEFLATED) as archive:
        for source in sources:
            archive.writestr(source.name, source.read_bytes())
    if memory.tell() > 32 * 1024 * 1024:
        raise ValueError("压缩后的数据超过 Probe 的 32 MiB 导入上限。")
    with output.open("xb") as dest:
        dest.write(memory.getbuffer())
    return [p.name for p in sources]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("board", type=Path, help="已保存的 .kicad_pcb 文件")
    parser.add_argument("-o", "--output", type=Path, help="新的 ZIP 路径")
    parser.add_argument("-s", "--sheet", action="append", default=[], help="附加原理图，可多次指定")
    args = parser.parse_args()
    dest = args.output or args.board.with_suffix(".probe.zip")
    try:
        names = export_project(args.board, dest, args.sheet)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(f"{dest}  ({', '.join(names)})")


def register(pcbnew, wx):
    class ProbeExport(pcbnew.ActionPlugin):
        def defaults(self):
            self.name = "导出到 Probe"
            self.category = "Export"
            self.description = "将上次保存的 PCB 和同名原理图导出为本地 ZIP"
            self.show_toolbar_button = False

        def Run(self):
            try:
                board = Path(str(pcbnew.GetBoard().GetFileName()))
                paths = collect_files(board)
                note = "\n".join(p.name for p in paths)
                message = f"只导出以下文件上次保存到磁盘的版本。未保存的更改不会导出。\n\n{note}\n\n继续导出？"
                if wx.MessageBox(message, self.name, wx.YES_NO | wx.ICON_QUESTION) != wx.YES:
                    return
                with wx.FileDialog(None, self.name, defaultDir=str(board.parent),
                                   defaultFile=board.stem + ".probe.zip",
                                   wildcard="Probe ZIP (*.zip)|*.zip", style=wx.FD_SAVE) as dialog:
                    if dialog.ShowModal() != wx.ID_OK:
                        return
                    path = dialog.GetPath()
                    export_project(board, path)
                wx.MessageBox("已生成本地文件，请在 Probe 中导入。\n" + path, self.name, wx.OK)
            except FileExistsError:
                wx.MessageBox("文件已存在，请使用新的文件名。", self.name, wx.OK | wx.ICON_WARNING)
            except (OSError, ValueError) as exc:
                wx.MessageBox(str(exc), self.name, wx.OK | wx.ICON_ERROR)

    ProbeExport().register()


if __name__ == "__main__":
    main()
else:
    try:
        import pcbnew
        import wx
    except ImportError:
        pass
    else:
        if hasattr(pcbnew, "ActionPlugin"):
            register(pcbnew, wx)
