"""Synthetic fixtures; no private board files or network downloads are needed."""
from io import BytesIO
from pathlib import Path
import struct
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch

from server.altium import parse_files


def sample(ext):
    return (Path(__file__).resolve().parents[1] / "examples" / f"AltiumPulse.{ext}").read_bytes()


class BoardTests(unittest.TestCase):
    def test_ascii_project(self):
        b = parse_files({"demo.PCBDOC": sample("PcbDoc"), "main.SchDoc": sample("SchDoc"),
                         "main.PrjPcb": b"[Design]\nDocumentPath=unused.PcbDoc"})
        self.assertEqual((b["name"], b["width"], b["height"]), ("demo", 50.8, 30.48))
        self.assertEqual(b["schematic"]["matched"], 5)
        self.assertEqual(b["nets"], ["3V3", "5V_IN", "GND"])
        self.assertEqual(len(b["tracks"]), 4)
        u = b["components"][1]
        self.assertEqual((u["ref"], u["module"]), ("U1", "电源"))
        pin = u["pads"][0]
        self.assertEqual((pin["x"], pin["y"], pin["net"]), (21.844, 19.05, "GND"))
        c = b["components"][-1]
        self.assertEqual((c["ref"], c["side"], c["rotation"]), ("C1", "bottom", 270))
        self.assertEqual((c["x"], c["y"]), (33.02, 15.24))
        self.assertTrue(all(c["schematic"] for c in b["components"]))

    def test_sch_without_pcb(self):
        b = parse_files({"only.schdoc": sample("SchDoc")})
        self.assertFalse(b["components"])
        self.assertEqual(b["schematic"]["refs"][1],
                         {"ref": "U1", "sheet": "only.schdoc", "value": "AMS1117-3.3"})
        with self.assertRaises(ValueError):
            parse_files({"p.PrjPcb": b"DocumentPath=../other.PcbDoc"})

    def test_binary_stream_records(self):
        # Inert compound-file adapter exercises the actual binary record decoders.
        def block(data):
            return struct.pack("<I", len(data)) + data

        geom = struct.pack("<B2xH2xH4x4i8x2i7xd", 1, 0, 0, 1200000, 4000000, 100000, 200000,
                           0, 0, 45.0)
        streams = {
            "Board6/Data": block(b"|VX0=0mil|VY0=0mil|VX1=1000mil|VY1=500mil"),
            "Components6/Data": block(b"|X=120mil|Y=400mil|LAYER=TOP|SOURCEDESIGNATOR=TP3"),
            "Nets6/Data": block(b"|NAME=3V3"),
            "Pads6/Data": b"\x02" + block(b"\x011") + block(b"") * 3 + block(geom) + block(b""),
            "Tracks6/Data": b"\x04" + block(struct.pack("<B2xH8x5i", 32, 0, 1200000, 4000000,
                                                        3200000, 4000000, 100000)),
        }

        class Reader:
            def __init__(self, *args):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def exists(self, key):
                return key in streams

            def get_size(self, key):
                return len(streams[key])

            def openstream(self, key):
                return BytesIO(streams[key])

        payload = {"demo.CSPcbDoc": bytes.fromhex("D0 CF 11 E0 A1 B1 1A E1") + bytes(2048)}
        with patch.dict(sys.modules, {"olefile": SimpleNamespace(OleFileIO=Reader)}):
            b = parse_files(payload)
            p = b["components"][0]["pads"][0]
            self.assertEqual((p["net"], p["x"], p["y"], p["rotation"]), ("3V3", 3.048, 2.54, 315))
            self.assertEqual((p["w"], p["h"]), (0.254, 0.508))
            self.assertEqual(b["tracks"][0]["side"], "bottom")
            streams["Pads6/Data"] = streams["Pads6/Data"][:-1]
            with self.assertRaises(ValueError):
                parse_files(payload)

    def test_ipc2581(self):
        b = parse_files({"Demo.ipc2581": sample("xml")})
        self.assertEqual((b["width"], b["height"]), (50, 30))
        self.assertEqual(len(b["tracks"]), 2)
        self.assertEqual((b["tracks"][0]["x1"], b["tracks"][0]["y1"]), (7, 9))
        p, q = b["components"][0]["pads"]
        self.assertEqual((p["net"], p["rotation"], p["x"], p["y"]), ("GND", 270, 25, 16))
        self.assertEqual((q["net"], q["x"], q["y"]), ("3V3", 25, 14))
        self.assertEqual(b["components"][-1]["side"], "bottom")
        self.assertEqual(b["components"][-1]["pads"][0]["w"], 2)
        b = parse_files({"Inches.xml": sample("xml").replace(b"MILLIMETER", b"INCH")})
        self.assertEqual((b["width"], b["height"]), (1270, 762))

    def test_reject_invalid(self):
        for files in ({"x.xml": b"<unrelated/>"},
                      {"x.xml": b"<!DOCTYPE doc><doc/>"},
                      {"x.xml": b"<IPC-2581"},
                      {"x.xml": sample("xml").replace(b'Set net="3V3"', b'Set net="wrong"')},
                      {"x.PcbDoc": b"|RECORD=Component|X=0|Y=inf"},
                      {"x.PcbDoc": b"broken file"},
                      {"x.PcbDoc": sample("PcbDoc"), "y.xml": sample("xml")}):
            with self.subTest(files=list(files)), self.assertRaises(ValueError) as ctx:
                parse_files(files)
            self.assertFalse(str(ctx.exception).isascii())
