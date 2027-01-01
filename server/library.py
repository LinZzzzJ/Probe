"""Read exported component tables and local, text-based references."""
import base64
import csv
import io
import re
import json
import subprocess
import sys
from pathlib import Path


def rows(data):
    try:
        text = data.decode("utf-8-sig")
    except UnicodeError:
        text = data.decode("gb18030")
    reader = csv.DictReader(io.StringIO(text), delimiter="\t" if "\t" in text.partition("\n")[0] else ",")
    for i, row in enumerate(reader):
        if i >= 60000:
            raise ValueError("表格上限为 60000 行")
        yield {re.sub(r"[ _-]", "", k).lower(): v.strip()[:512] for k, v in row.items() if k and v}


def get(r, names, default=""):
    return next((r[k] for k in names.split() if r.get(k)), default)


def pin_board(name, data):
    from .eda_model import Board, pad, number
    board = Board(name=Path(name).stem, format="PCB 引脚表 · mm")
    groups = {}
    for r in rows(data):
        ref = get(r, "refdes ref reference 位号")
        pin = get(r, "pinnumber pinnum pin pad 引脚")
        net = get(r, "netname net 网络")
        side = get(r, "side layer 面", "top").lower()
        x, y = get(r, "pinx x x(mm)"), get(r, "piny y y(mm)")
        if not ref or not pin or not x or not y or side not in ("top", "bottom", "正面", "背面"):
            raise ValueError("引脚表需 RefDes、Pin、Net、X、Y，单位 mm，Y 轴向下。")
        face = "bottom" if side in ("bottom", "背面") else "top"
        value, pins = groups.setdefault(ref, (get(r, "value part 型号"), []))
        pins.append(pad(pin, net, number(x), number(y), number(r.get("width", 1)), number(r.get("height", 1)), side=face))
    for ref, (value, pins) in groups.items():
        p = pins[0]
        board.component(ref, value, p["x"], p["y"], 0, p["side"], pins)
    board.warnings.append("导出引脚表。板框与封装为估算，缺少尺寸时焊盘按 1 mm 显示。")
    return board.finish()


def material(data):
    result = []
    seen = set()
    for r in rows(data):
        refs = get(r, "refdes ref reference references designator 位号")
        model = get(r, "mpn manufacturerpartnumber partnumber 型号 料号 value 器件值")
        if not refs or not model:
            raise ValueError("BOM 需要位号和型号两列，例如 RefDes,MPN")
        for ref in re.split(r"[,、;\s]+", refs):
            if not ref:
                continue
            if ref in seen or len(seen) >= 10000:
                raise ValueError("BOM 有重复位号或超过一万项，请检查 " + ref)
            result.append(dict(ref=ref, model=model, vendor=get(r, "manufacturer vendor 厂商 制造商"),
                               package=get(r, "package footprint 封装")))
            seen.add(ref)
    if not result:
        raise ValueError("未找到 BOM 数据")
    return result


def read(payload):
    name = str(payload.get("name", ""))[:180]
    content = payload.get("content")
    if not isinstance(content, str):
        raise ValueError("请提供有效文件")
    data = base64.b64decode(content, validate=True)
    if len(data) > 16 * 1024**2:
        raise ValueError("单份资料限 16 MiB")
    suffix = Path(name).suffix.lower()
    if suffix in (".csv", ".tsv"):
        return {"bom": material(data)}
    if suffix in (".txt", ".md"):
        pages = [data.decode("utf-8-sig").strip()]
    elif suffix == ".pdf":
        try:
            result = subprocess.run([sys.executable, "-I", "-B", str(Path(__file__).resolve())],
                input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=25,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            pages = json.loads(result.stdout)
        except (ValueError, OSError, subprocess.TimeoutExpired):
            raise ValueError("无法提取 PDF。请使用未加密的文字版文件，源码版请安装 pypdf。") from None
    else:
        raise ValueError("支持 BOM CSV、TSV 和 PDF、TXT、Markdown 资料")
    if not any(p.strip() for p in pages):
        raise ValueError("没有可检索文字，请先对扫描件做 OCR。")
    return {"doc": {"name": name, "pages": pages, "size": len(data)}}


if __name__ == "__main__":
    import os
    if os.environ.get("PROBE_DESKTOP_HOME"):
        sys.path.insert(0, str(Path(os.environ["PROBE_DESKTOP_HOME"]) / "dependencies.zip"))
    # Only add the exact wheel already cached by the source build, if present.
    import hashlib
    wheel = Path(__file__).resolve().parents[1] / ".tools/pack/pypdf-7.4.2-py3-none-any.whl"
    if wheel.is_file() and hashlib.sha256(wheel.read_bytes()).hexdigest() == "50c057d2928b337757944aff50d9da4f72666381f9f94f3684f490f1380bd3f7":
        sys.path.insert(0, str(wheel))
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(sys.stdin.buffer.read()))
    if reader.is_encrypted or len(reader.pages) > 600:
        sys.exit(1)
    pages, total = [], 0
    for page in reader.pages:
        text = page.extract_text()
        total += len(text)
        if total > 2000000:
            sys.exit(1)
        pages.append(text)
    print(json.dumps(pages, ensure_ascii=True))
