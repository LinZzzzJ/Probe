"""Offline design import. Read the user-selected data in memory, never open linked paths."""
from __future__ import annotations

from collections import defaultdict
from io import BytesIO
import json
import re
from pathlib import PurePosixPath
import zipfile
import zlib

from . import eda_easyeda, eda_kicad
from .eda_model import Board


_MAX_SIZE = 32 * 1024 * 1024
_MAX_FILES = 512
_KICAD = {".kicad_pcb", ".kicad_sch"}
_PRO = {".epcb", ".esch", ".efoo", ".epcb2", ".esch2", ".epru"}
_SUPPORTED = _KICAD | _PRO | {".json"}


def _inputs(files):
    if not files or len(files) > _MAX_FILES or sum(map(len, files.values())) > _MAX_SIZE:
        raise ValueError("请选择一个不超过 32 MiB 的工程")
    remaining = _MAX_SIZE
    items = []
    for name, content in files.items():
        path = PurePosixPath(name.replace("\\", "/"))
        if path.suffix.lower() in (".zip", ".epro", ".epro2"):
            # EasyEDA Standard backups may wrap a single ZIP in a second ZIP.
            # Accept that exact structure once, never recursively or by extracting.
            with zipfile.ZipFile(BytesIO(content)) as outer:
                if len(outer.infolist()) == 1:
                    child = outer.infolist()[0]
                    if child.filename.lower().endswith(".zip"):
                        if (child.file_size > remaining or child.compress_type not in
                                (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                            raise ValueError("压缩包过大或使用了不支持的压缩格式")
                        content = outer.read(child)
            with zipfile.ZipFile(BytesIO(content)) as archive:
                if len(archive.infolist()) > 10000:
                    raise ValueError("压缩包项目过多，请移除无关文件")
                for entry in archive.infolist():
                    member = PurePosixPath(entry.filename)
                    ext = member.suffix.lower()
                    if ext not in _SUPPORTED or member.name.startswith("._"):
                        continue
                    if ext == ".json" and member.name.lower() in ("project.json", "manifest.json"):
                        continue
                    if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                        raise ValueError("请改用普通 ZIP 压缩或直接选择设计文件")
                    if entry.file_size > remaining or len(items) >= _MAX_FILES:
                        raise ValueError("解压后设计文件过多或超过 32 MiB")
                    remaining -= entry.file_size
                    if ext == ".epcb" and re.fullmatch(r"[A-Fa-f0-9]{32}", member.stem):
                        member = path.with_suffix(".epcb")
                    items.append((member, archive.read(entry)))
        elif path.suffix.lower() in _SUPPORTED:
            remaining -= len(content)
            if remaining < 0 or len(items) >= _MAX_FILES:
                raise ValueError("设计文件过多或超过 32 MiB")
            items.append((path, content))
    # v2 templates must be read before board instances.
    return sorted(items, key=lambda pair: pair[0].suffix.lower() != ".efoo")


def parse_files(files: dict[str, bytes]) -> dict:
    """Parse one board with optional schematic sheets. Raise ValueError on unsupported data."""
    board = Board()
    library = defaultdict(list)
    pcb = False
    try:
        for file, content in _inputs(files):
            ext = file.suffix.lower()
            text = content.decode("utf-8-sig")
            is_pcb = ext in (".kicad_pcb", ".epcb", ".epcb2", ".epru")
            if ext in _KICAD:
                family = "KiCad"
            elif ext in _PRO:
                family = "嘉立创EDA 专业版"
            else:
                data = json.loads(text)
                kind = eda_easyeda.standard_type(data)
                if kind not in ("1", "3", "5"):
                    continue
                family = "嘉立创EDA 标准版"
                is_pcb = kind == "3"
            if board.format and board.format != family:
                raise ValueError("一次只能导入同一 EDA 格式的设计文件")
            if is_pcb and pcb:
                raise ValueError("发现多个 PCB，请一次选择一块板及对应的原理图")
            if not board.name or is_pcb:
                board.name = file.stem
            pcb = pcb or is_pcb
            board.format = family
            if ext in _KICAD:
                eda_kicad.read(board, file.name, text)
            elif ext in _PRO:
                eda_easyeda.professional(board, file.name, text, library)
            else:
                eda_easyeda.standard(board, file.name, data)
        if not board.format:
            raise ValueError("未发现可用的设计文件，请选择 KiCad 或嘉立创EDA 原理图及 PCB")
        return board.finish()
    except (zipfile.BadZipFile, zlib.error, RuntimeError, EOFError, OSError,
            KeyError, IndexError, AttributeError, TypeError, OverflowError,
            UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError("文件内容无效或版本暂不支持，请检查源文件、编码及压缩包") from exc
    except ValueError as exc:
        if str(exc).isascii():
            raise ValueError("数据格式或坐标无效，请核对工程版本") from exc
        raise
