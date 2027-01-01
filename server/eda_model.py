"""Shared board geometry. Coordinates are millimetres, positive Y down."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
import math
import re


def number(value) -> float:
    n = float(value)
    if not math.isfinite(n) or abs(n) > 1e7:
        raise ValueError("坐标超出可解析范围")
    return n


def _label(value, limit=512):
    if value is None:
        return ""
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        raise ValueError("位号、器件值或网络名格式无效")
    text = str(value)
    if len(text) > limit or "\x00" in text:
        raise ValueError("位号、器件值或网络名过长或无效")
    return text


def rotated(x, y, degrees):
    a = math.radians(degrees)
    return (x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a))


def pad(number_, net, x, y, w, h, rotation=0, *, side=None):
    if w <= 0 or h <= 0:
        raise ValueError("焊盘尺寸无效")
    result = dict(number=_label(number_), net=_label(net), x=x, y=y,
                  w=round(w, 6), h=round(h, 6), rotation=rotation % 360)
    if side is not None:
        result["side"] = side
    return result


def bounds(points):
    xs, ys = zip(*points)
    return min(xs), min(ys), max(xs), max(ys)


def module(ref, value, pads):
    """Heuristics for navigation only. Never infer safe voltages from these labels."""
    ref = ref.upper()
    text = value.upper()
    nets = " ".join(p["net"].upper().split("/")[-1] for p in pads)
    if re.search(r"STM(32|8)|ESP(32|82)|GD32|RP2[03]|ATMEGA|ATTINY|CH32|NRF5|PIC\d|MSP430|MCU", text):
        return "主控"
    if re.search(r"MAX(32|48)|SP(32|48)|W5500|CH34|FT23|CP210|SN65|TJA|MCP25|RS[- ]?(485|232)|CAN", text):
        return "通信"
    if re.search(r"BME|BMP[0-9]|MPU|SHT\d|DHT\d|ICM-?|ADXL|LIS[23]|LM35|SENSOR|INA\d", text):
        return "传感"
    if re.search(r"TPS\d|AMS1117|LM(78|25|11)|MP1[45]|XC62|AP21|SY8|LDO|BUCK|BOOST|DCDC|REGULATOR", text):
        return "电源"
    if re.search(r"MOTOR|DRV|ULN2|TB66|A4988|L298|IR21|MOSFET", text):
        return "驱动"
    if re.match(r"[XY]\d", ref) or re.search(r"XTAL|CRYSTAL|OSCILLATOR", text):
        return "时钟"
    if re.match(r"(J|CN|P|CON)\d", ref):
        return "接口"
    if re.search(r"RESET|NRST|RST[_\d ]|RST$|~RST", nets):
        return "复位"
    if re.search(r"X(IN|OUT)|XTAL|OSC|MCO|CLK_OUT", nets):
        return "时钟"
    if re.search(r"UART|CAN|SDA|SCL|SCK|MOSI|MISO|RS485|USB_|TXD?|RXD?|SPI", nets):
        return "通信"
    if re.search(r"VCC|VDD|VBUS|VIN|VOUT|VBAT|(?:^|[ +_])\d+(?:\.\d+)?V\d*|^GND$", nets):
        return "电源"
    return "其他"


@dataclass
class Board:
    name: str = ""
    format: str = ""
    components: list = field(default_factory=list)
    tracks: list = field(default_factory=list)
    edge: list = field(default_factory=list)
    wires: list = field(default_factory=list)
    refs: list = field(default_factory=list)
    nets: set = field(default_factory=set)
    warnings: list = field(default_factory=list)
    pads: int = 0

    def component(self, ref, value, x, y, rotation, side, pads):
        self.pads += len(pads)
        if len(self.components) >= 8000 or self.pads > 60000:
            raise ValueError("请将工程拆分为较小的单板后导入")
        # Estimate the visual extent and center, including packages anchored on pin 1.
        corners = []
        for p in pads:
            # Through pads are listed once, on the mounting side by default.
            if p.setdefault("side", side) not in ("top", "bottom"):
                raise ValueError("焊盘面别无效")
            dx, dy = rotated(p["x"] - x, p["y"] - y, -rotation)
            for sx, sy in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
                u, v = rotated(sx*p["w"]/2, sy*p["h"]/2, p["rotation"] - rotation)
                corners.append((dx + u, dy + v))
        x1, y1, x2, y2 = bounds(corners or [(-1, -1), (1, 1)])
        ox, oy = rotated((x1+x2)/2, (y1+y2)/2, rotation)
        self.components.append(dict(
            ref=_label(ref or f"@{len(self.components)+1}"), value=_label(value, 2048),
            x=x+ox, y=y+oy, w=round(max(.01, x2-x1), 6), h=round(max(.01, y2-y1), 6),
            rotation=rotation % 360, side=side, pads=pads,
        ))
        self.nets.update(p["net"] for p in pads if p["net"])

    def line(self, start, end, width, side, net):
        if len(self.tracks) == 50000:
            raise ValueError("板上走线超过 50000 段，请先拆分设计")
        net = _label(net)
        self.tracks.append(dict(x1=start[0], y1=start[1], x2=end[0], y2=end[1],
                                width=round(width, 6), side=side, net=net or ""))
        if net:
            self.nets.add(net)

    def symbol(self, ref, value, sheet):
        ref, value, sheet = _label(ref), _label(value, 2048), _label(sheet, 1024)
        if ref and not ref.startswith("#") and "?" not in ref:
            if len(self.refs) >= 20000:
                raise ValueError("原理图符号过多")
            self.refs.append(dict(ref=ref, value=value, sheet=sheet))

    def finish(self):
        if not self.components and not self.refs:
            raise ValueError("未发现可解析的器件，请核对文件版本和封装数据")
        if not self.components:
            self.warnings.append("仅读取了原理图位号和器件值。请一起导入 PCB 以定位焊盘。")
        if not self.refs:
            self.warnings.append("缺少可关联的原理图位号，当前按 PCB 数据展示。")

        x1, y1, x2, y2 = bounds(self.edge or [(0, 0)])
        if x2 - x1 < .001 or y2 - y1 < .001:
            if self.components:
                self.warnings.append("未读取到完整板框，外形按器件位置估算。")
                extents = []
                for c in self.components:
                    d = math.hypot(c["w"], c["h"]) / 2 + 2
                    extents.extend([(c["x"]-d, c["y"]-d), (c["x"]+d, c["y"]+d)])
                x1, y1, x2, y2 = bounds(extents)
        if self.components and not any(p["net"] for c in self.components for p in c["pads"]):
            self.warnings.append("未能关联焊盘网络，不能自动选择测点。")
        symbols = {}
        conflicts = set()
        for item in self.refs:
            key, val = item["ref"], item["value"]
            if key in symbols and symbols[key] and val and val != symbols[key]:
                conflicts.add(key)
            if key not in symbols or val:
                symbols[key] = val
        if conflicts:
            self.warnings.append("原理图中同一位号存在多个器件值，已跳过相关关联。")
        counts = Counter(c["ref"] for c in self.components)
        matched, mismatch = 0, []
        if any(n > 1 for n in counts.values()):
            self.warnings.append("PCB 存在重复位号，相关器件不自动关联原理图。")
        for c in self.components:
            ref = c["ref"]
            c["schematic"] = ref in symbols and ref not in conflicts and counts[ref] == 1
            if c["schematic"]:
                matched += 1
                if not c["value"]:
                    c["value"] = symbols[ref]
                elif symbols[ref] and c["value"] != symbols[ref]:
                    mismatch.append(ref)
            c["module"] = module(ref, c["value"], c["pads"])
            for p in [c, *c["pads"]]:
                p["x"], p["y"] = round(p["x"]-x1, 6), round(p["y"]-y1, 6)
        for t in self.tracks:
            for k in ("1", "2"):
                t["x"+k] = round(t["x"+k]-x1, 6)
                t["y"+k] = round(t["y"+k]-y1, 6)
        if self.refs and self.components and matched != len(symbols):
            self.warnings.append(f"原理图中有 {len(symbols) - matched} 个位号无法唯一匹配 PCB，请核对工程版本。")
        if mismatch:
            self.warnings.append(f"{len(mismatch)} 个匹配位号的器件值不同，已保留 PCB 值，请核对 " + "、".join(mismatch[:6]))
        return dict(name=self.name, format=self.format, width=round(x2-x1, 6),
                    height=round(y2-y1, 6), components=self.components, tracks=self.tracks,
                    nets=sorted(_label(n) for n in self.nets), warnings=list(dict.fromkeys(self.warnings)),
                    schematic=dict(refs=self.refs, matched=matched, wires=self.wires))
