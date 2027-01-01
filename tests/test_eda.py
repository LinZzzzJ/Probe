from io import BytesIO
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

from server.eda import parse_files


EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


def example(ext):
    path = EXAMPLES / f"Pulse.{ext}"
    return {path.name: path.read_bytes()}


def archive(files):
    buff = BytesIO()
    with ZipFile(buff, "w", ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    return buff.getvalue()


def lines(*rows):
    return "\n".join(json.dumps(row) for row in rows)


def v3(*records):
    return "\n".join(json.dumps({"type": kind, "id": key}) + "||" + json.dumps(body) + "|"
                     for kind, key, body in records).encode()


class EdaTests(unittest.TestCase):
    def test_sample_zip_and_files_are_identical(self):
        board = parse_files(example("zip"))
        self.assertEqual(board, parse_files({**example("kicad_sch"), **example("kicad_pcb")}))
        self.assertEqual((board["name"], board["width"], board["height"]), ("Pulse", 60, 36))
        self.assertEqual(len(board["components"]), 15)
        self.assertEqual(board["schematic"]["matched"], 15)
        self.assertEqual(len(board["tracks"]), 40)
        self.assertEqual(board["warnings"], [])
        parts = {c["ref"]: c for c in board["components"]}
        self.assertEqual(parts["U2"]["module"], "主控")
        self.assertEqual(parts["TP3"]["pads"][0]["net"], "3V3")
        self.assertIn("GND", board["nets"])

    def test_kicad_back_rotated_offset(self):
        text = r'''(kicad_pcb (net 1 "CLK")
            (gr_rect (start -20 5) (end 10 40) (layer "Edge.Cuts"))
            (footprint "Lib:R" (layer "B.Cu") (at -5 20 90)
              (fp_text reference "R1")
              (fp_text value "foo (bar) \"ok\"")
              (pad "1" smd rect (at 2 0 90) (size 1 2) (net 1))
              (pad "2" smd rect (at -2 0 90) (size 1 2) (net 2 "GND"))))'''
        c = parse_files({"test.kicad_pcb": text.encode()})["components"][0]
        self.assertEqual((c["x"], c["y"], c["side"], c["rotation"]), (15, 15, "bottom", 270))
        self.assertEqual(c["value"], 'foo (bar) "ok"')
        self.assertEqual(c["pads"][0], dict(x=15, y=13, w=1, h=2, rotation=270, net="CLK", number="1", side="bottom"))

    def test_kicad_card_edge_separate_copper_faces(self):
        design = b"""(kicad_pcb (gr_rect (start 0 0) (end 25 20) (layer "Edge.Cuts"))
          (footprint "CardEdge" (layer "F.Cu") (at 8 6) (property "Reference" "J1")
            (pad "A1" connect rect (at 0 0) (size 1 3) (layers "F.Cu" "F.Mask") (net 1 "3V3"))
            (pad "B1" connect rect (at 0 0) (size 1 3) (layers "B.Cu" "B.Mask") (net 2 "5V"))
            (pad "P" thru_hole circle (at 4 0) (size 2 2) (layers "*.Cu" "*.Mask") (net 3 "GND"))
            (pad "X" smd rect (at 0 1) (size 1 3) (layers "In1.Cu") (net 4 "HIDDEN"))))"""
        c = parse_files({"edge.kicad_pcb": design})["components"][0]
        self.assertEqual(c["side"], "top")
        self.assertEqual([(p["number"], p["side"], p["net"], p["x"], p["y"]) for p in c["pads"]], [
            ("A1", "top", "3V3", 8, 6), ("B1", "bottom", "5V", 8, 6), ("P", "top", "GND", 12, 6),
        ])

    def test_sheet_geometry_for_cross_probing(self):
        doc = b'(kicad_sch (symbol (at 12 7 0) (property "Reference" "U1")) (wire (pts (xy 1 2)(xy 2 3))))'
        sheet = parse_files({"a.kicad_sch": doc})["schematic"]
        self.assertEqual(sheet["refs"][0]["at"], [12, 7])
        self.assertEqual(sheet["wires"][0]["b"], [2, 3])

    def test_schematic_alone_preserves_reference_data(self):
        sch = b'(kicad_sch (lib_symbols (symbol "Fake")) (symbol (property "Reference" "U1")))'
        b = parse_files({"main.kicad_sch": sch})
        self.assertEqual(b["components"], [])
        self.assertEqual(b["schematic"]["refs"], [dict(ref="U1", value="", sheet="main.kicad_sch")])
        self.assertTrue(b["warnings"])

    def test_mismatch_warning(self):
        sch = b'(kicad_sch (symbol (property "Reference" "U2") (property "Value" "Other")))'
        b = parse_files({**example("kicad_pcb"), "main.kicad_sch": sch})
        self.assertTrue(any("U2" in w for w in b["warnings"]))

    def test_conflicting_sheets_do_not_attach_wrong_value(self):
        b = parse_files({
            **example("kicad_pcb"),
            "A.kicad_sch": b'(kicad_sch (symbol (property "Reference" "U2") (property "Value" "one")))',
            "B.kicad_sch": b'(kicad_sch (symbol (property "Reference" "U2") (property "Value" "two")))',
        })
        self.assertEqual(b["schematic"]["matched"], 0)
        self.assertTrue(b["warnings"])

    def test_easyeda_standard(self):
        pcb = {"head": {"docType": "3"}, "shape": [
            "TRACK~1~10~~100 100 200 100 200 200 100 200 100 100~id",
            "TRACK~1~2~GND~110 110 120 110~line",
            "LIB~110~110~~0~~id~1#@$TEXT~P~110~114~1~0~~4~~5~C1~a#@$PAD~RECT~110~110~4~2~2~GND~1~0~~0~p",
        ]}
        sch = {"head": "1~v", "shape": [
            "LIB~110~110~~0~~id~1#@$T~P~210~140~0~#000000~Arial~~~~~comment~C1~1~start~g"
            "#@$T~N~210~140~0~#000000~Arial~~~~~comment~10u~1~start~g"
        ]}
        b = parse_files({"top.json": json.dumps(pcb).encode(), "main.json": json.dumps(sch).encode()})
        self.assertEqual(b["schematic"]["matched"], 1)
        c = b["components"][0]
        self.assertEqual((b["width"], c["value"], c["side"], c["x"]), (25.4, "10u", "bottom", 2.54))
        self.assertEqual(b["tracks"][0]["width"], .254)

    def test_easyeda_standard_mixed_layers(self):
        pcb = {"docType": 3, "shape": [
            "LIB~110~110~~0~~id~1#@$TEXT~P~110~114~1~0~~3~~5~J1~a"
            "#@$PAD~RECT~110~110~4~2~1~3V3~A~0~~0~p"
            "#@$PAD~RECT~110~110~4~2~2~5V~B~0~~0~p2"
            "#@$PAD~RECT~120~110~4~2~11~GND~C~0~~0~p3",
        ]}
        b = parse_files({"contacts.json": json.dumps(pcb).encode()})
        c = b["components"][0]
        self.assertEqual(c["side"], "top")
        self.assertEqual([(p["net"], p["side"]) for p in c["pads"]],
                         [("3V3", "top"), ("5V", "bottom"), ("GND", "top")])

    def test_easyeda_standard_multiple_sheets(self):
        sheet = {"docType": 1, "shape": ["LIB~100~100~~0~~id~1#@$T~P~100~100~0~#000000~Arial~~~~~comment~C1~1~start~g"]}
        container = {"docType": 5, "schematics": [sheet, {"dataStr": json.dumps(sheet)}]}
        refs = parse_files({"parts.json": json.dumps(container).encode()})["schematic"]["refs"]
        self.assertEqual([s["sheet"] for s in refs], ["parts.json #1", "parts.json #2"])

    def test_wrapped_easyeda_standard_backup(self):
        payload = json.dumps({"docType": "3", "shape": ["PAD~RECT~110~110~4~2~2~GND~1~0~~0~p"]})
        inner = archive({"full.json": payload})
        b = parse_files({"project.zip": archive({"inner.zip": inner})})
        self.assertEqual(b["nets"], ["GND"])
        with self.assertRaises(ValueError):
            parse_files({"project.zip": archive({"inner.zip": archive({"inner.zip": inner})})})

    def test_easyeda_pro_v2_project(self):
        content = {
            "FOOTPRINT/fp.efoo": lines(["PAD", "e1", 0, "", 1, "1", 50, 0, 0, None, ["RECT", 40, 20]]),
            "PCB/main.epcb": lines(
                ["COMPONENT", "c1", "", 1, 100, -100, 90, {}],
                ["ATTR", "r", 0, "c1", 3, 0, 0, "Designator", "TP1"],
                ["ATTR", "f", 0, "c1", 3, 0, 0, "Footprint", "fp"],
                ["PAD_NET", "c1", "1", "3V3"],
                ["POLY", "a", "", "", 11, 5, [0, 0, "L", 200, 0, 200, -200, 0, -200, 0, 0]]),
            "SHEET/main.esch": lines(
                ["COMPONENT", "x", "a", 0, 0, 0],
                ["ATTR", "s", "x", "Designator", "TP1"]),
            "project.json": "{}",
        }
        b = parse_files({"a.epro": archive(content)})
        self.assertEqual(b["width"], 5.08)
        self.assertEqual(b["schematic"]["matched"], 1)
        p = b["components"][0]["pads"][0]
        self.assertEqual((p["x"], p["y"], p["rotation"], p["net"]), (2.54, 1.27, 270, "3V3"))

    def test_easyeda_pro_v3_embedded_footprint(self):
        b = parse_files({
            "main.epcb2": v3(
                ("DOCHEAD", "f", dict(docType="FOOTPRINT", uuid="fp1")),
                ("PAD", "e1", dict(num="1", centerX=5, centerY=-5, defaultPad=dict(width=20, height=40))),
                ("DOCHEAD", "p", dict(docType="PCB", uuid="pcb1")),
                ("COMPONENT", "c", dict(layerId=1, x=30, y=-100, angle=0)),
                ("ATTR", "r", dict(parentId="c", key="Designator", value="U1")),
                ("ATTR", "f", dict(parentId="c", key="Footprint", value="fp1")),
                ("PAD_NET", '["PAD_NET","c","1","e1"]', dict(padNet="VCC")),
                ("POLY", "o", dict(layerId=11, path=[0, 0, "L", 400, 0, 400, -200])),
            ),
            "main.esch2": v3(
                ("DOCHEAD", "s", dict(docType="SCH_PAGE", uuid="m")),
                ("COMPONENT", "s1", {}),
                ("ATTR", "r", dict(parentId="s1", key="Designator", value="U1")),
                ("ATTR", "v", dict(parentId="s1", key="Value", value="STM32G0")),
            ),
        })
        c = b["components"][0]
        self.assertEqual((b["width"], b["height"]), (10.16, 5.08))
        self.assertEqual((c["module"], c["x"], c["y"]), ("主控", .889, 2.667))
        self.assertEqual(c["pads"][0]["net"], "VCC")

    def test_easyeda_pro_flip_also_changes_copper_faces(self):
        loc = dict(centerX=5, centerY=5, defaultPad=dict(width=20, height=10))
        data = v3(("DOCHEAD", "f", dict(docType="FOOTPRINT", uuid="fp")),
                  ("PAD", "a", dict(num="1", layerId=1, **loc)),
                  ("PAD", "b", dict(num="2", layerId=2, **loc)),
                  ("PAD", "c", dict(num="3", layerId=12, **loc)),
                  ("DOCHEAD", "b", dict(docType="PCB", uuid="pcb")),
                  ("COMPONENT", "top", dict(layerId=1, x=50, y=-100, angle=90, attrs={"Footprint": "fp"})),
                  ("COMPONENT", "btm", dict(layerId=2, x=150, y=-100, angle=90, attrs={"Footprint": "fp"})))
        top, bottom = parse_files({"flip.epcb2": data})["components"]
        self.assertEqual([p["side"] for p in top["pads"]], ["top", "bottom", "top"])
        self.assertEqual([p["side"] for p in bottom["pads"]], ["bottom", "top", "bottom"])

    def test_easyeda_underside_mirror_before_rotation(self):
        data = v3(("DOCHEAD", "f", dict(docType="FOOTPRINT", uuid="fp")),
                  ("PAD", "p", dict(num="1", centerX=20, centerY=10, padAngle=45, defaultPad=dict(width=15, height=40))),
                  ("DOCHEAD", "b", dict(docType="PCB", uuid="pcb")),
                  ("COMPONENT", "a", dict(layerId=2, x=100, y=-100, angle=90, attrs={"Footprint": "fp"})),
                  ("PAD_NET", '["PAD_NET","a","1","p"]', dict(padNet="CLK")),
                  ("POLY", "o", dict(layerId=11, path=[0, 0, "L", 200, 0, 200, -200])))
        c = parse_files({"bottom.epcb2": data})["components"][0]
        p = c["pads"][0]
        self.assertEqual((c["side"], p["x"], p["y"], p["rotation"]), ("bottom", 2.794, 2.032, 315))

    def test_epro2_ids_scoped_by_document(self):
        sheet = v3(("DOCHEAD", "h", dict(docType="SCH_PAGE", uuid="sheet")),
                   ("COMPONENT", "c1", {}), ("ATTR", "r", dict(parentId="c1", key="Designator", value="U8")))
        pcb = v3(("DOCHEAD", "h", dict(docType="PCB", uuid="board")),
                 ("COMPONENT", "c1", dict(layerId=1, x=100, y=-100)),
                 ("ATTR", "r", dict(parentId="c1", key="Designator", value="R1")))
        b = parse_files({"test.epro2": archive({"design.epru": sheet + b"\n" + pcb})})
        self.assertEqual(b["components"][0]["ref"], "R1")
        self.assertEqual(b["schematic"]["refs"][0]["ref"], "U8")
        self.assertEqual(b["schematic"]["matched"], 0)
        with self.assertRaisesRegex(ValueError, "多个 PCB"):
            parse_files({"test.epru": pcb + b"\n" + pcb.replace(b"board", b"new")})

    def test_reject_invalid_ambiguous_or_oversized(self):
        for item in [
            {"a.kicad_pcb": b"(kicad_pcb (unclosed)"},
            {"a.kicad_pcb": b"(kicad_pcb (footprint R (at nan 3)))"},
            {"a.kicad_pcb": b"(kicad_pcb (footprint R (at inf 4)))"},
            {"a.zip": b"broken"},
            {"a.kicad_pcb": b"(" * 200 + b")" * 200},
            {"a.kicad_pcb": b"(kicad_pcb)", "b.kicad_pcb": b"(kicad_pcb)"},
            {"a.json": b"{}"},
        ]:
            with self.subTest(item=item), self.assertRaises(ValueError):
                parse_files(item)
        with patch("server.eda._MAX_SIZE", 1024), self.assertRaisesRegex(ValueError, "解压"):
            parse_files({"a.zip": archive({"a.kicad_pcb": " " * 2048})})


if __name__ == "__main__":
    unittest.main()
