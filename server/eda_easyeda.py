"""Import EasyEDA Standard source documents and Pro v2/v3 placement records."""
from __future__ import annotations

from collections import defaultdict
import json
from itertools import groupby

from .eda_model import number, pad, rotated

MIL = .0254
UNIT = MIL * 10


def standard_type(data):
    if not isinstance(data, dict):
        return ""
    head = data.get("head", {})
    if isinstance(head, dict):
        return str(head.get("docType", data.get("docType", "")))
    return str(head).split("~", 1)[0]


def _std_pad(row):
    # Standard stores the actual PCB copper layer, independent of placement.
    side = {"1": "top", "2": "bottom"}.get(row[6])
    return pad(row[8], row[7], *(number(v)*UNIT for v in row[2:6]), -number(row[11] or 0), side=side)


def standard(board, filename, data):
    kind = standard_type(data)
    if kind == "5":
        for i, sheet in enumerate(data.get("schematics", []), start=1):
            if "shape" not in sheet:
                sheet = sheet.get("dataStr", {})
                if isinstance(sheet, str):
                    sheet = json.loads(sheet)
            if standard_type(sheet) == "1":
                standard(board, f"{filename} #{i}", sheet)
        return
    pcb = kind == "3"
    for shape in data["shape"]:
        head, *nested = shape.split("#@$")
        line = head.split("~")
        if line[0] == "LIB":
            params = line[3].strip(chr(96)).split(chr(96))
            attrs = dict(zip(params[::2], params[1::2]))
            ref = attrs.get("pre", "")
            name = attrs.get("name", "")
            pads = []
            bottom = pcb and len(line) > 7 and line[7] == "2"
            for item in nested:
                r = item.split("~")
                if pcb and r[0] == "PAD":
                    if r[6] in ("1", "2", "11"):
                        pads.append(_std_pad(r))
                elif r[0] == ("TEXT" if pcb else "T"):
                    if r[1] == "P":
                        ref = r[10 if pcb else 12]
                        bottom |= pcb and r[7] == "4"
                    elif r[1] == "N":
                        name = r[10 if pcb else 12]
            if pcb:
                faces = {p.get("side") for p in pads} - {None}
                if faces == {"bottom"}:
                    bottom = True
                board.component(ref, name, number(line[1])*UNIT, number(line[2])*UNIT,
                                -number(line[4] or 0), "bottom" if bottom else "top", pads)
            else:
                board.symbol(ref, name, filename)
        elif pcb and line[0] == "PAD" and line[6] in ("1", "2", "11"):
            p = _std_pad(line)
            board.component("", "", p["x"], p["y"], p["rotation"],
                            "bottom" if line[6] == "2" else "top", [p])
        elif pcb and line[0] == "TRACK" and line[2] in ("1", "2", "10"):
            xy = [number(a) * UNIT for a in line[4].split()]
            pairs = list(zip(xy[::2], xy[1::2]))
            if line[2] == "10":
                board.edge.extend(pairs)
            else:
                for a, b in zip(pairs, pairs[1:]):
                    board.line(a, b, number(line[1])*UNIT, "top" if line[2]=="1" else "bottom", line[3])
        elif pcb and line[0] == "CIRCLE" and line[5] == "10":
            x, y, r = (number(v)*UNIT for v in line[1:4])
            board.edge.extend([(x-r, y-r), (x+r, y+r)])
        elif pcb and line[0] == "RECT" and line[5] == "10":
            x, y, w, h = (number(v)*UNIT for v in line[1:5])
            board.edge.extend([(x, y), (x+w, y+h)])


def _outline(board, path):
    if not path:
        return
    if path[0] == "R":
        x, y, w, h = (number(v)*MIL for v in path[1:5])
        for u, v in [(0, 0), (0, h), (w, 0), (w, h)]:
            dx, dy = rotated(u, v, -number(path[5] or 0))
            board.edge.append((x + dx, -y + dy))
    elif path[0] == "CIRCLE":
        x, y, r = (number(v)*MIL for v in path[1:4])
        board.edge.extend([(x-r, -y-r), (x+r, -y+r)])
    else:
        i = 0
        while i < len(path):
            if path[i] in ("L", "C"):
                i += 1
            elif path[i] in ("ARC", "CARC"):
                i += 2
            else:
                board.edge.append((number(path[i])*MIL, -number(path[i+1])*MIL))
                i += 2


def _v3_records(text):
    """Yield only geometry and bindings. Never load or follow blob references."""
    doc = uuid = ""
    decoder = json.JSONDecoder()
    for raw in text.splitlines():
        raw = raw.strip()
        if not raw:
            continue
        header, pos = decoder.raw_decode(raw)
        if header["type"] in ("BLOB", "IMAGE"):
            continue
        if raw[pos:pos+2] != "||" or not raw.endswith("|"):
            raise ValueError("嘉立创EDA 专业版记录格式不完整")
        kind = header["type"]
        if kind == "DOCHEAD":
            head = json.loads(raw[pos+2:-1])
            doc, uuid = head["docType"], head["uuid"]
        elif doc in ("FOOTPRINT", "PCB", "SCH_PAGE") and kind in (
            "COMPONENT", "ATTR", "PAD", "POLY", "LINE", "PAD_NET"
        ):
            yield doc, uuid, kind, header["id"], json.loads(raw[pos+2:-1])


def _v2_records(filename, text):
    """Adapt old JSON arrays to the v3 geometry fields used below."""
    uuid, ext = filename.rsplit(".", 1)
    doc = {"efoo": "FOOTPRINT", "esch": "SCH_PAGE", "epcb": "PCB"}[ext.lower()]
    for line in text.strip().splitlines():
        if not line.strip():
            if doc == "FOOTPRINT":
                break
            continue
        row = json.loads(line)
        kind = row[0]
        if kind == "COMPONENT":
            obj = {} if doc == "SCH_PAGE" else dict(layerId=row[3], x=row[4], y=row[5],
                                                    angle=row[6], attrs=row[7] if len(row)>7 else {})
        elif kind == "ATTR":
            parent, key, value = (2, 3, 4) if doc == "SCH_PAGE" else (3, 7, 8)
            if doc != "SCH_PAGE" and row[5] in ("Designator", "Footprint", "Device", "Name", "Value"):
                key, value = 5, 6
            obj = dict(parentId=row[parent], key=row[key], value=row[value])
        elif kind == "PAD":
            info = row[10]
            dims = dict(width=info[1], height=info[2]) if info[0] in ("ELLIPSE", "RECT", "OVAL") else {}
            obj = dict(netName=row[3], layerId=row[4], num=row[5], centerX=row[6], centerY=row[7],
                       padAngle=row[8], defaultPad=dims)
        elif kind == "PAD_NET":
            yield doc, uuid, kind, [kind, row[1], row[2], row[4] if len(row)>4 else ""], {"padNet": row[3]}
            continue
        elif kind == "POLY":
            obj = dict(layerId=row[4], path=row[6])
        elif kind == "LINE":
            obj = dict(netName=row[3], layerId=row[4], startX=row[5], startY=row[6],
                       endX=row[7], endY=row[8], width=row[9])
        else:
            continue
        yield doc, uuid, kind, row[1], obj


def _value(attributes):
    for key in ("Value", "Manufacturer Part", "Name", "DeviceName"):
        val = attributes.get(key)
        if not isinstance(val, str) or not val or val.startswith("="):
            continue
        if val.startswith("{"):
            val = json.loads(val).get("name", "")
        if val:
            return val
    return ""


def _pro_pad(item, net, x=0, y=0, angle=0, *, bottom=False):
    shape = item["defaultPad"]
    if not shape or not shape.get("width") or not shape.get("height"):
        return None
    # Mirror local Y before placement on the underside, then convert to screen axes.
    # Pro stores layer IDs relative to the footprint master. Flipping an
    # instance also exchanges its front and back copper layers.
    layer = item.get("layerId")
    if layer not in (None, 1, 2, 12):
        return None
    side = None
    if layer in (1, 2):
        side = "bottom" if ((layer == 2) != bottom) else "top"
    sign = 1 if bottom else -1
    dx, dy = rotated(number(item["centerX"])*MIL, sign*number(item["centerY"])*MIL, angle)
    return pad(item["num"], net, x+dx, y+dy, number(shape["width"])*MIL, number(shape["height"])*MIL,
               angle + sign*number(item.get("padAngle") or 0), side=side)


def professional(board, filename, text, library):
    v3 = filename.lower().endswith(("2", ".epru"))
    records = _v3_records(text) if v3 else _v2_records(filename, text)
    if v3:  # Every v3 file carries its own independent footprint masters.
        library = defaultdict(list)
    index = 0
    seen_pcb = False
    for (doc, uuid), rows in groupby(records, key=lambda row: row[:2]):
        if doc == "PCB":
            if seen_pcb:
                raise ValueError("工程包含多个 PCB，请导出单块 PCB 和对应的图纸。")
            seen_pcb = True
        if doc == "SCH_PAGE":
            index += 1
        sheet = f"{filename} #{index}" if index and filename.lower().endswith(".epru") else filename
        _professional_document(board, sheet, rows, library, doc)


def _professional_document(board, filename, records, library, document):
    instances = {}
    attrs = defaultdict(dict)
    links = {}
    for doc, uuid, kind, key, obj in records:
        if doc == "FOOTPRINT":
            if kind == "PAD":
                library[uuid].append((key, obj))
        elif kind == "ATTR":
            attrs[obj["parentId"]][obj["key"]] = obj["value"]
        elif kind == "COMPONENT":
            instances[key] = obj
        elif doc == "PCB":
            if kind == "PAD_NET":
                if "padNum" in obj and isinstance(key, str) and not key.startswith("["):
                    cid, num, local = key, obj["padNum"], obj.get("padId", "")
                else:
                    _, cid, num, local = json.loads(key) if isinstance(key, str) else key
                links[(cid, str(num), local)] = obj.get("padNet") or ""
            elif kind == "POLY" and obj["layerId"] == 11:
                _outline(board, obj["path"])
            elif kind == "LINE":
                start = number(obj["startX"])*MIL, -number(obj["startY"])*MIL
                end = number(obj["endX"])*MIL, -number(obj["endY"])*MIL
                if obj["layerId"] == 11:
                    board.edge.extend([start, end])
                elif obj["layerId"] in (1, 2):
                    board.line(start, end, number(obj["width"])*MIL,
                               "top" if obj["layerId"] == 1 else "bottom", obj.get("netName"))
            elif kind == "PAD":
                p = _pro_pad(obj, obj.get("netName"))
                if p:
                    board.component("", "", p["x"], p["y"], p["rotation"],
                                    "bottom" if obj["layerId"] == 2 else "top", [p])
    for cid, obj in instances.items():
        props = obj.get("attrs") or {}
        fields = {**(props if isinstance(props, dict) else {}), **attrs[cid]}
        ref = fields.get("Designator", "")
        value = _value(fields)
        if document == "SCH_PAGE":
            if ref not in ("sheet", "netflag", "netport"):
                board.symbol(ref, value, filename)
            continue
        x = number(obj.get("x", obj.get("positionX")))*MIL
        y = -number(obj.get("y", obj.get("positionY")))*MIL
        angle = -number(obj.get("angle") or 0)
        bottom = obj["layerId"] == 2
        pads = []
        master = library.get(fields.get("Footprint"))
        if not master:
            board.warnings.append("部分封装缺少焊盘库，请一起导入完整工程。")
        else:
            for pid, item in master:
                num = str(item["num"])
                net = links.get((cid, num, pid), links.get((cid, num, ""), ""))
                p = _pro_pad(item, net, x, y, angle, bottom=bottom)
                if p:
                    pads.append(p)
                else:
                    board.warnings.append("部分异形焊盘或非外层焊盘未映射。")
        board.component(ref, value, x, y, angle, "bottom" if bottom else "top", pads)
