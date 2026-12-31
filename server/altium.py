"""Read selected Altium-family records and IPC-2581 board data entirely in memory."""
from __future__ import annotations

from collections import defaultdict
from io import BytesIO
from pathlib import PurePosixPath
import re
import struct
from xml.etree import ElementTree as ET

from .eda_model import Board, number, pad, rotated

_LIMIT = 32 * 1024 * 1024
_OLE = bytes.fromhex("D0 CF 11 E0 A1 B1 1A E1")
_XML = {".xml", ".ipc2581"}
_PCB = {".pcbdoc", ".cspcbdoc"}
_SCH = {".schdoc", ".csschdoc"}
_UNIT = 0.0254 / 10000


def _text(raw):
    for enc in ("utf-8-sig", "gb18030", "latin1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass


def _props(raw):
    if len(raw) > 4_000_000 or raw.count(b"|") > 100000:
        raise ValueError("Altium 属性记录过长")
    props = {}
    for item in raw.rstrip(b"\x00").split(b"|"):
        key, sep, value = item.partition(b"=")
        if sep:
            key = key.strip().upper()
            utf = key.startswith(b"%UTF8%")
            name = key[6:] if utf else key
            if name not in props or utf:
                props[name] = value.strip()
    return {k.decode("ascii", "ignore"): _text(v) for k, v in props.items()}


def _length(v):
    if isinstance(v, float):
        return number(v)
    v = v.lower().strip()
    for suffix, factor in (("mil", .0254), ("mm", 1), ("inch", 25.4), ("in", 25.4)):
        if v.endswith(suffix):
            return number(v[:-len(suffix)]) * factor
    return number(v) * .0254


def _records(data, tag=None, count=1):
    offset = 0
    while offset < len(data):
        if tag is not None:
            if data[offset] != tag:
                raise ValueError("Altium 二进制对象版本未支持，请导出 IPC-2581")
            offset += 1
        parts = []
        for _ in range(count):
            length = struct.unpack_from("<I", data, offset)[0] & 0xffffff
            offset += 4
            if offset + length > len(data):
                raise ValueError("Altium 对象数据截断")
            parts.append(data[offset:offset+length])
            offset += length
        yield parts


def _pascal(data):
    if not data:
        return ""
    if len(data) <= data[0]:
        raise ValueError("Altium 字符串不完整")
    return _text(data[1:1+data[0]])


def _binary(raw, schematic):
    try:
        import olefile
    except ImportError as exc:
        raise ValueError("读取二进制文档需要安装 olefile，或改用 ASCII 与 IPC-2581 文件") from exc
    # Select only the relevant streams, never unpack embedded OLE objects or models.
    with olefile.OleFileIO(BytesIO(raw)) as ole:
        def stream(key):
            if not ole.exists(key):
                return b""
            if ole.get_size(key) > len(raw):
                raise ValueError("Altium 数据流长度无效")
            return ole.openstream(key).read()

        if schematic:
            for part, in _records(stream("FileHeader")):
                yield _props(part)
            return
        for kind, key in (("Board", "Board6"), ("Net", "Nets6"), ("Component", "Components6")):
            for part, in _records(stream(key + "/Data")):
                yield {**_props(part), "RECORD": kind}
        for part, text in _records(stream("Texts6/Data"), 5, 2):
            if len(part) > 41 and (part[40] or part[41]):
                yield {"RECORD": "Text", "COMPONENT": struct.unpack_from("<H", part, 7)[0],
                       "TEXT": _pascal(text), "DESIGNATOR": str(bool(part[41])),
                       "COMMENT": str(bool(part[40]))}
        for name, _, _, _, part, _ in _records(stream("Pads6/Data"), 2, 6):
            layer, net, owner, x, y, w, h, bw, bh, angle = struct.unpack_from("<B2xH2xH4x4i8x2i7xd", part)
            if layer == 32 and bw > 0 and bh > 0:
                w, h = bw, bh
            yield {"RECORD": "Pad", "NAME": _pascal(name), "LAYER": str(layer),
                   "NET": net, "COMPONENT": owner, "ROTATION": angle,
                   "X": x*_UNIT, "Y": y*_UNIT, "XSIZE": w*_UNIT, "YSIZE": h*_UNIT}
        for part, in _records(stream("Tracks6/Data"), 4):
            layer, net, x, y, ex, ey, width = struct.unpack_from("<B2xH8x5i", part)
            if part[2] != 2:
                yield {"RECORD": "Track", "NET": net, "LAYER": str(layer),
                       "X1": x*_UNIT, "Y1": y*_UNIT, "X2": ex*_UNIT, "Y2": ey*_UNIT,
                       "WIDTH": width*_UNIT}


def _read(raw, schematic=False):
    if raw.startswith(_OLE):
        try:
            yield from _binary(raw, schematic)
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError("无法读取此版本的 Altium 二进制文档，请尝试导出 ASCII 或 IPC-2581") from exc
    else:
        if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
            raw = raw.decode("utf-16").encode()
        for line in BytesIO(raw.removeprefix(b"\xef\xbb\xbf")):
            if line.strip():
                yield _props(line.strip())


def _schematic(board, sheet, raw):
    symbols = {}
    index = 0
    for rec in _read(raw, True):
        kind = rec.get("RECORD")
        if not kind:
            continue
        if kind == "1":
            symbols[index] = {"ref": rec.get("DESIGNATOR"), "value": rec.get("LIBREFERENCE", "")}
        elif kind in ("34", "41"):
            owner = int(rec.get("OWNERINDEX", 0))
            text = rec.get("TEXT", "")
            if owner in symbols and text and not text.startswith("="):
                if kind == "34":
                    symbols[owner]["ref"] = text
                elif rec.get("NAME", "").upper() in ("COMMENT", "VALUE"):
                    symbols[owner]["value"] = text
        index += 1
    for symbol in symbols.values():
        board.symbol(symbol["ref"], symbol["value"], sheet)


def _side(layer):
    return {"TOP": "top", "TOPLAYER": "top", "1": "top",
            "BOTTOM": "bottom", "BOTTOMLAYER": "bottom", "32": "bottom"}.get(layer.upper().replace(" ", ""))


def _board(board, raw):
    nets, components, labels = {}, {}, defaultdict(dict)
    pads, tracks = [], []
    for rec in _read(raw):
        kind = rec.get("RECORD", "").lower()
        layer = rec.get("LAYER", "TOP")
        side = _side(layer)
        if kind == "board":
            for key in rec:
                if re.fullmatch("VX[0-9]+", key):
                    board.edge.append((_length(rec[key]), -_length(rec["VY"+key[2:]])))
        elif kind == "net":
            idx = int(rec.get("ID", len(nets)))
            if idx in nets or len(nets) >= 65535:
                raise ValueError("网络编号重复或数量过多")
            nets[idx] = rec.get("NAME", "")
        elif kind == "component":
            idx = int(rec.get("ID", len(components)))
            if idx in components or len(components) >= 8000:
                raise ValueError("元件编号重复或数量过多")
            components[idx] = rec
        elif kind == "text":
            owner = int(rec.get("COMPONENT", -1))
            for field in ("DESIGNATOR", "COMMENT"):
                if rec.get(field, "").upper() in ("TRUE", "T", "1") and rec.get("TEXT"):
                    labels[owner][field] = rec["TEXT"]
        elif kind == "pad" and (side or layer.upper() in ("MULTILAYER", "74")):
            if len(pads) >= 60000:
                raise ValueError("板上焊盘超过 60000 个")
            pads.append((int(rec.get("COMPONENT", -1)), side, int(rec.get("NET", -1)),
                         pad(rec.get("NAME", ""), "", _length(rec["X"]), -_length(rec["Y"]),
                             _length(rec.get("XSIZE") or rec["TOPXSIZE"]),
                             _length(rec.get("YSIZE") or rec["TOPYSIZE"]),
                             -number(rec.get("ROTATION", 0)))))
        elif kind == "track" and side and rec.get("KEEPOUT", "").upper() != "TRUE":
            if len(tracks) >= 50000:
                raise ValueError("板上走线超过 50000 段")
            tracks.append(((_length(rec["X1"]), -_length(rec["Y1"])),
                           (_length(rec["X2"]), -_length(rec["Y2"])),
                           _length(rec["WIDTH"]), side, int(rec.get("NET", -1))))
    if any(len(n) > 512 for n in nets.values()):
        raise ValueError("Altium 网络名称过长")
    grouped = defaultdict(list)
    board.nets.update(n for n in nets.values() if n)
    for owner, side, net, p in pads:
        p["net"] = nets.get(net, "")
        if owner in components:
            owner_side = _side(components[owner].get("LAYER", "TOP"))
            if side and owner_side and side != owner_side:
                if "跨面焊盘未显示，请核对实物焊盘。" not in board.warnings:
                    board.warnings.append("跨面焊盘未显示，请核对实物焊盘。")
                continue
            grouped[owner].append(p)
        else:
            board.component("", "独立焊盘", p["x"], p["y"], p["rotation"], side or "top", [p])
    for idx, c in components.items():
        label = labels[idx]
        ref = label.get("DESIGNATOR") or c.get("SOURCEDESIGNATOR") or c.get("DESIGNATOR", "")
        value = label.get("COMMENT") or c.get("COMMENT") or c.get("SOURCELIBREFERENCE") or c.get("PATTERN", "")
        board.component(ref, value, _length(c["X"]), -_length(c["Y"]), -number(c.get("ROTATION", 0)),
                        _side(c.get("LAYER", "TOP")) or "top", grouped[idx])
    for a, b, width, side, net in tracks:
        if width > 0:
            board.line(a, b, width, side, nets.get(net, ""))



def _ipc(board, raw):
    text = raw.decode("utf-8-sig")
    if "\x00" in text or "<!DOCTYPE" in text or "<!ENTITY" in text or text.count("<") > 700000:
        raise ValueError("IPC-2581 XML 过大、含 DTD 或编码未支持")
    root = ET.fromstring(text)
    for item in root.iter():
        item.tag = item.tag.rsplit("}", 1)[-1]
    if root.tag != "IPC-2581":
        raise ValueError("该 XML 不是 IPC-2581 文件")
    steps = root.findall(".//CadData/Step")
    if len(steps) != 1:
        raise ValueError("请选择只包含一个 Step 的 IPC-2581 单板文件")
    step = steps[0]
    units = root.find(".//CadHeader").get("units", "").upper()
    scale = {"MILLIMETER": 1, "MILLIMETRE": 1, "MM": 1, "MICRON": .001, "INCH": 25.4,
             "MIL": .0254}.get(units)
    if not scale:
        raise ValueError("IPC-2581 文件坐标单位未支持")

    def mm(value):
        return number(value) * scale

    def point(elem):
        return mm(elem.attrib["x"]), -mm(elem.attrib["y"])

    def angle(elem):
        transform = elem.find("Xform")
        return -number(transform.get("rotation", 0)) if transform is not None else 0

    def name(value):
        if len(value) > 512:
            raise ValueError("IPC-2581 标识符过长")
        return value

    def warn(message):
        if message not in board.warnings:
            board.warnings.append(message)

    layer_sides = {layer.get("name"): layer.get("side", "").lower()
                   for layer in root.findall(".//CadData/Layer")
                   if layer.get("layerFunction") in ("CONDUCTOR", "SIGNAL", "POWER_GROUND")
                   and layer.get("side") in ("TOP", "BOTTOM")}
    if not layer_sides:
        raise ValueError("IPC-2581 未找到明确的外层导体定义")
    for vertex in step.findall("./Profile/Polygon/*"):
        if vertex.tag in ("PolyBegin", "PolyStepSegment", "PolyStepCurve"):
            board.edge.append(point(vertex))
    shapes = {}
    for entry in root.iter("EntryStandard"):
        for shape in entry:
            d = shape.get("diameter") or shape.get("outerDiameter")
            w, h = shape.get("width", d), shape.get("height", d)
            if w and h:
                shapes[entry.attrib["id"]] = mm(w), mm(h)
    widths = {e.get("id"): mm(e.find("LineDesc").get("lineWidth", 0))
              for e in root.iter("EntryLineDesc") if e.find("LineDesc") is not None}

    def size(element):
        primitive = element.find("StandardPrimitiveRef")
        if primitive is not None and primitive.get("id") in shapes:
            return shapes[primitive.get("id")]
        warn("部分异形焊盘仅显示位置，尺寸用 0.5 mm 标记代替。")
        return .5, .5

    def draw(features, side, net):
        location = features.find("Location")
        dx, dy = point(location) if location is not None else (0, 0)
        if features.find("Xform") is not None:
            warn("带独立变换的线路未显示。")
            return
        for path in features:
            if path.tag not in ("Line", "Polyline"):
                continue
            desc = path.find("LineDesc")
            desc_ref = path.find("LineDescRef")
            width = mm(desc.get("lineWidth", 0)) if desc is not None else 0
            if desc_ref is not None:
                width = widths.get(desc_ref.get("id"), 0)
            if width <= 0:
                continue
            if path.tag == "Line":
                board.line((dx+mm(path.get("startX")), dy-mm(path.get("startY"))),
                           (dx+mm(path.get("endX")), dy-mm(path.get("endY"))), width, side, net)
                continue
            previous = None
            for v in path:
                if v.tag in ("PolyBegin", "PolyStepSegment", "PolyStepCurve"):
                    x, y = point(v)
                    current = (dx+x, dy+y)
                    if v.tag == "PolyStepSegment" and previous:
                        board.line(previous, current, width, side, net)
                    previous = current

    logical = {}
    for item in step.findall("LogicalNet"):
        net = name(item.get("name", ""))
        if net:
            board.nets.add(net)
        for pin in item.findall("PinRef"):
            key = (pin.get("componentRef"), pin.get("pin"))
            if key in logical and logical[key] != net:
                raise ValueError("IPC-2581 同一引脚被分配到多个网络，请核对工程")
            logical[key] = net

    # Board-space copper features take precedence over package-space fallbacks.
    physical = defaultdict(list)
    for layer in step.findall("LayerFeature"):
        side = layer_sides.get(layer.get("layerRef"))
        if not side:
            continue
        for group in layer.findall("Set"):
            net = name(group.get("net", ""))
            for features in group.findall("Features"):
                draw(features, side, net)
            for land in group.findall("Pad"):
                assign = land.find("PinRef")
                if assign is None or land.find("Location") is None:
                    continue
                ref = assign.get("componentRef") or group.get("componentRef")
                pin = assign.get("pin", "")
                expected = logical.get((ref, pin))
                if net and expected and expected != net:
                    raise ValueError("IPC-2581 逻辑网络与焊盘网络不符，请检查 PCB 版本")
                physical[ref, side].append(pad(pin, net or expected, *point(land.find("Location")),
                                                *size(land), angle(land)))
    packages = {p.get("name"): p for p in step.findall("Package")}
    seen = set()
    budget = 240000
    for comp in step.findall("Component"):
        ref = name(comp.attrib["refDes"])
        if ref in seen:
            raise ValueError("IPC-2581 位号重复，请选择单板数据")
        seen.add(ref)
        side = layer_sides.get(comp.get("layerRef"))
        if not side:
            warn("已跳过安装层无法确定的 IPC-2581 元件。")
            continue
        x, y = point(comp.find("Location"))
        rotation = angle(comp)
        package = comp.get("packageRef")
        placed = physical[ref, side]
        present = {p["number"] for p in placed}
        transform = comp.find("Xform")
        mirror = transform is not None and transform.get("mirror", "false").lower() in ("true", "1")
        if package in packages:
            budget -= len(packages[package])
            if budget < 0:
                raise ValueError("IPC-2581 复用封装过多，请拆分单板")
            for pin in packages[package].findall("Pin"):
                num = name(pin.get("number", ""))
                if not num or num in present or pin.find("Location") is None:
                    continue
                if mirror or side == "bottom":
                    warn("镜像或底层封装缺少外层实物焊盘坐标，已省略相关测点。")
                    continue
                ux, uy = rotated(*point(pin.find("Location")), rotation)
                placed.append(pad(num, logical.get((ref, num)), x+ux, y+uy,
                                  *size(pin), rotation+angle(pin)))
                if len(placed) > 60000:
                    raise ValueError("IPC-2581 引脚过多")
        board.component(ref, comp.get("part") or package, x, y, rotation, side, placed)


def parse_files(files: dict[str, bytes]) -> dict:
    """Load a single selected board plus explicitly supplied schematic sheets."""
    if not files or len(files) > 256 or sum(map(len, files.values())) > _LIMIT:
        raise ValueError("请选择一个不超过 32 MiB、256 个文件的工程")
    board = Board()
    has_board = False
    try:
        for path, raw in files.items():
            file = PurePosixPath(path.replace("\\", "/"))
            ext = file.suffix.lower()
            if ext == ".prjpcb":
                board.warnings.append("仅处理手动选中的文档，未读取项目清单链接。")
                continue
            if ext in _SCH:
                board.name = board.name or file.stem
                board.format = board.format or "Altium SchDoc"
                _schematic(board, file.name, raw)
            elif ext in _PCB | _XML:
                if has_board:
                    raise ValueError("请仅选择一份 PCB 或 IPC-2581 单板文件")
                has_board = True
                board.name = file.stem
                if ext in _XML:
                    board.format = "IPC-2581 XML"
                    _ipc(board, raw)
                else:
                    board.format = ("CircuitStudio" if ext == ".cspcbdoc" else "Altium Designer")
                    board.format += " · 二进制" if raw.startswith(_OLE) else " · ASCII"
                    _board(board, raw)
                if not board.components:
                    raise ValueError("未识别到器件或焊盘，请核对 Altium 版本或改用 IPC-2581 数据")
                board.warnings.append("板框和焊盘按外接尺寸展示，仅显示外层直线走线。请按实物核对方向和可测性。")
            else:
                raise ValueError("请仅选择 Altium PCB、SchDoc 或 IPC-2581 XML 文档")
        if not board.format:
            raise ValueError("请同时选择项目引用的 PCB 或 SchDoc 文档")
        return board.finish()
    except (KeyError, AttributeError, TypeError, IndexError, OverflowError, UnicodeError,
            RecursionError, ET.ParseError, struct.error) as exc:
        raise ValueError("无法解析 Altium 或 IPC-2581 内容，请检查文件版本、编码及完整性") from exc
    except ValueError as exc:
        if str(exc).isascii():
            raise ValueError("Altium 或 IPC-2581 数值无效，请核对源文件") from exc
        raise
