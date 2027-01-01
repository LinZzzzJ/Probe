"""KiCad 6+ S-expressions. Extract placement, connectivity and reference data only."""
from __future__ import annotations

import math
import re

from .eda_model import number, rotated, pad


_TOKEN = re.compile(r'\s+|;[^\n]*|[()]|"[^"\\]*(?:\\.[^"\\]*)*"|[^\s()";]+')
_ESCAPES = {'"': '"', '\\': '\\', 'n': '\n', 'r': '\r', 't': '\t'}


def _read(text):
    root = []
    stack = [root]
    pos = 0
    for i, token in enumerate(_TOKEN.finditer(text)):
        if token.start() != pos:
            raise ValueError("KiCad 字符串缺少引号")
        if i > 4_000_000 or len(stack) > 128:
            raise ValueError("KiCad 文件过于复杂")
        pos = token.end()
        s = token[0]
        if s == "(":
            sub = []
            stack[-1].append(sub)
            stack.append(sub)
        elif s == ")":
            if len(stack) == 1:
                raise ValueError("KiCad 文件括号不匹配")
            stack.pop()
        elif s.startswith('"'):
            stack[-1].append(re.sub(r'\\(.)', lambda m: _ESCAPES.get(m[1], m[0]), s[1:-1]))
        elif not s[0].isspace() and not s.startswith(";"):
            stack[-1].append(s)
    if len(stack) != 1 or pos != len(text) or len(root) != 1 or not isinstance(root[0], list):
        raise ValueError("KiCad 文件不完整")
    return root[0]


def _children(node, key):
    return (item for item in node if isinstance(item, list) and item and item[0] == key)


def _child(node, key):
    return next(_children(node, key), [])


def _field(node, key, default=""):
    field = _child(node, key)
    return field[1] if len(field) > 1 else default


def _prop(node, key):
    for prop in _children(node, "property"):
        if prop[1] == key:
            return prop[2]
    for text in _children(node, "fp_text"):
        if text[1] == key.lower():
            return text[2]
    return ""


def _point(node):
    return number(node[1]), number(node[2])


def _angle(at):
    return -number(at[3]) if len(at) > 3 and isinstance(at[3], str) and at[3] not in ("locked", "unlocked") else 0


def _net(node, lookup):
    n = _child(node, "net")
    if len(n) > 2:
        return n[2]
    # Older boards use a numeric reference. Some recent files use names directly.
    if len(n) > 1:
        return lookup.get(n[1], "" if n[1].isdigit() and lookup else n[1])
    return ""


def _board(board, root):
    lookup = {item[1]: item[2] for item in _children(root, "net") if len(item) > 2}
    board.nets.update(n for n in lookup.values() if n)
    for g in root:
        if not isinstance(g, list) or not g:
            continue
        kind = g[0]
        layer = _field(g, "layer")
        if kind in ("footprint", "module"):
            at = _child(g, "at")
            x, y = _point(at)
            angle = _angle(at)
            pads = []
            for p in _children(g, "pad"):
                if p[2] == "np_thru_hole":
                    continue
                # Copper layers in the board file are absolute, unlike a library's
                # local layer assignment. Opposite edge contacts may share an XY.
                layers = _child(p, "layers")[1:]
                front = "F.Cu" in layers or "*.Cu" in layers or "F&B.Cu" in layers
                back = "B.Cu" in layers or "*.Cu" in layers or "F&B.Cu" in layers
                if layers and not (front or back):
                    continue
                side = None
                if front != back:
                    side = "top" if front else "bottom"
                elif ("F.Mask" in layers) != ("B.Mask" in layers) and "*.Mask" not in layers:
                    side = "top" if "F.Mask" in layers else "bottom"
                p_at = _child(p, "at")
                # Saved pad positions are local, but their rotation is board-absolute.
                # Bottom-side footprint geometry is already flipped by KiCad.
                dx, dy = rotated(*_point(p_at), angle)
                pads.append(pad(p[1], _net(p, lookup), x+dx, y+dy,
                                *_point(_child(p, "size")), _angle(p_at), side=side))
            board.component(_prop(g, "Reference"), _prop(g, "Value"), x, y, angle,
                            "bottom" if layer == "B.Cu" else "top", pads)
        elif kind == "segment" and layer in ("F.Cu", "B.Cu"):
            board.line(_point(_child(g, "start")), _point(_child(g, "end")),
                       number(_field(g, "width")), "top" if layer == "F.Cu" else "bottom",
                       _net(g, lookup))
        elif layer == "Edge.Cuts":
            if kind == "gr_circle":
                center = _point(_child(g, "center"))
                r = math.dist(center, _point(_child(g, "end")))
                board.edge.extend([(center[0]-r, center[1]-r), (center[0]+r, center[1]+r)])
            elif kind in ("gr_line", "gr_rect", "gr_arc"):
                board.edge.extend(_point(item) for k in ("start", "mid", "end") for item in _children(g, k))
            elif kind == "gr_poly":
                board.edge.extend(map(_point, _children(_child(g, "pts"), "xy")))


def read(board, filename, text):
    root = _read(text)
    if root[0] == "kicad_sch" and filename.lower().endswith(".kicad_sch"):
        for symbol in _children(root, "symbol"):
            if _field(symbol, "on_board") == "no":
                continue
            n = len(board.refs)
            board.symbol(_prop(symbol, "Reference"), _prop(symbol, "Value"), filename)
            at = _child(symbol, "at")
            if len(board.refs) > n and len(at) >= 3:
                board.refs[-1]["at"] = list(_point(at))
        for wire in _children(root, "wire"):
            pts = [_point(xy) for xy in _children(_child(wire, "pts"), "xy")]
            for a, b in zip(pts, pts[1:]):
                if len(board.wires) >= 30000:
                    raise ValueError("原理图线段超过 30000，请按图页导入")
                board.wires.append(dict(sheet=filename, a=list(a), b=list(b)))
    elif root[0] == "kicad_pcb" and filename.lower().endswith(".kicad_pcb"):
        _board(board, root)
    else:
        raise ValueError("文件头与 KiCad 扩展名不匹配")
