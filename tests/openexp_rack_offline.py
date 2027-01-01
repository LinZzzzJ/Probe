"""Execute with the openEXP interpreter, using an inert VISA transport only."""

import json
import sys
from pathlib import Path

sys.path[:0] = [sys.argv[1], str(Path(__file__).resolve().parents[1] / "server")]
from bench_plan import script
from bench_sdk import NATIVE, catalog

lib = json.loads(json.dumps(catalog()))


def example(*pairs):
    slots = {
        m: {"id": m, "model": m, "address": "USB0::0x0001::0x0001::" + str(i) + "::INSTR"}
        for i, (m, k) in enumerate(pairs)
    }
    return {
        "slots": list(slots.values()),
        "steps": [
            {
                "slot": m,
                "id": str(i),
                "op": k,
                "params": next(
                    o["params"]
                    for d in lib["devices"]
                    if d["model"] == m
                    for o in d["ops"]
                    if o["key"] == k
                ),
            }
            for i, (m, k) in enumerate(pairs)
        ],
    }


from detector_gui import bench_blocks

bad = []
count = 0
for d in lib["devices"]:
    for op in d["ops"]:
        if op["mode"] == "native":
            continue
        for ch in range(1, d["channels"] + 1) if "channel" in op["params"] else [1]:
            values = op.get("choices") or op.get("limits", [[None]] * d["channels"])[ch - 1]
            for val in values:
                try:
                    bench_blocks.validate(
                        {"model": d["model"], "action": op["key"], "channel": ch, "value": val}
                    )
                    count += 1
                except ValueError as e:
                    bad.append((d["model"], op["key"], str(e)))
print("visa", count, "failure", len(bad), bad[:2])
problems = {}
for d in lib["devices"]:
    for op in d["ops"]:
        if op["mode"] != "native":
            continue
        try:
            script(example((d["model"], op["key"])), lib, True)
        except ValueError as e:
            problems[op["key"]] = str(e)[:65]
print("special cases", len(problems), str(problems)[:670])
assert not bad and set(problems) == {"capture.start", "capture.wait", "capture.stop"}
for stop in ("capture.wait", "capture.stop"):
    script(example(("UDP Capture", "capture.start"), ("UDP Capture", stop)), lib, True)
import os
import tempfile
from threading import Event, Barrier
from unittest.mock import patch

from instrument_control.instruments import base
from instrument_control.transport import visa_transport as vt

# Fail closed if an upstream driver bypasses the stub. No device discovery or sessions.
patch.object(vt, "_resource_manager", side_effect=AssertionError("unexpected transport")).start()
from bench_run import execute

events = []


class Stub:
    def __init__(self, addr, *args, **kwargs):
        self.is_open = False
        self.model = "DM3068" if "::0::" in addr else ("DP832" if "::3::" in addr else "DS1054Z")

    def open(self):
        self.is_open = True
        events.append("open")

    def close(self):
        self.is_open = False
        events.append("close")

    def query(self, cmd, **kwargs):
        events.append(cmd)
        if cmd == b"*IDN?\n":
            return ("RIGOL," + self.model + ",test,offline").encode()
        if rendezvous and b"MEAS" in cmd and b"CURR" not in cmd:
            rendezvous.wait(timeout=3)
        return b"DCV" if cmd == b":FUNC?\n" else b"3.3"


plan = example(("DM3068", "measure_voltage"), ("DS1054Z", "measure_vpp"))
origin = os.getcwd()
rendezvous = None


def run(plan):
    draft, rows = script(plan, lib, False)
    with (
        tempfile.TemporaryDirectory() as t,
        patch.object(Path, "home", return_value=Path(t)),
        patch.object(vt, "VisaTransport", Stub),
        patch.object(base, "VisaTransport", Stub),
    ):
        try:
            return execute(draft, rows, events.append, Event())
        finally:
            os.chdir(origin)


assert run(plan)["status"] == "success"
assert len([e for e in events if isinstance(e, dict) and e.get("value") == 3.3]) == 2
assert events.count("close") == 2
events.clear()
plan["steps"][0]["gate"] = [1, 2]
assert run(plan)["status"] == "error"
assert events.count("close") == 2
assert not any(isinstance(e, bytes) and b"VPP" in e for e in events)
plan["slots"][1]["address"] = plan["slots"][0]["address"]
try:
    script(plan, lib, False)
except ValueError:
    pass
else:
    raise AssertionError("conflicting addresses")

from copy import deepcopy

from bench_files import export_file, import_file
from detector_gui import experiment_model as exp

assert {k.split(".")[0] for k in exp.BLOCKS if k not in exp.DEPRECATED_BLOCKS} == set(NATIVE)
used = {o["key"] for d in lib["devices"] for o in d["ops"] if o["mode"] == "native"}
assert set(exp.BLOCKS) - set(exp.DEPRECATED_BLOCKS) - {"flow.extension"} <= used
for pairs in [
    [("DM3068", "measure_voltage"), ("DS1054Z", "measure_vpp")],
    [("MSO64", "scope.identify"), ("DPA932A", "psu.measure_voltage"), ("流程工具", "flow.wait")],
    [("BDM_36A8ET", "det.read_ina219")],
]:
    original = example(*pairs)
    if pairs[0][0].startswith("BDM"):
        original["slots"][0]["address"] = "COM9"
    f = export_file(original, lib)["document"]
    read = import_file(f, lib)["plan"]
    assert script(original, lib, False)[1] == script(read, lib, False)[1]
    original["steps"][0]["gate"] = [0, 5]
    try:
        export_file(original, lib)
    except ValueError:
        pass
    else:
        raise AssertionError("must preserve stop conditions")
altered = deepcopy(f)
altered["inputs"]["graph"]["metadata"]["shared_resources"] = ["fixture"]
try:
    import_file(altered, lib)
except ValueError:
    pass
else:
    raise AssertionError("must never drop shared resource requirements")
events.clear()
assert run(example(("DM3068", "dm3068.identify")))["status"] == "success"
assert events.count("close") == 1

guided = example(
    ("DM3068", "measure_voltage"),
    ("DP832", "measure_voltage"),
    ("DP832", "measure_current"),
    ("DS1054Z", "measure_vpp"),
)
script(dict(guided, guided=True), lib, False)
for unsafe in [
    example(("DP832", "set_voltage")),
    example(("DM3068", "measure_resistance"), ("DP832", "measure_voltage")),
]:
    try:
        script(dict(unsafe, guided=True), lib, False)
    except ValueError:
        pass
    else:
        raise AssertionError("invalid guided operation")

events.clear()
parallel = dict(
    example(("DM3068", "measure_voltage"), ("DS1054Z", "measure_vpp")), guided=True, parallel=True
)
rendezvous = Barrier(2)
result = run(parallel)
rendezvous = None
assert result["status"] == "success", (result, events)
assert events.count("close") == 2
assert sorted(e["index"] for e in events if isinstance(e, dict) and e.get("value") == 3.3) == [0, 1]
for invalid in [dict(parallel, guided=False), dict(parallel, steps=parallel["steps"][:1])]:
    try:
        script(invalid, lib, False)
    except ValueError:
        pass
    else:
        raise AssertionError("no unchecked parallel jobs")

events.clear()
triple = dict(
    example(
        ("DM3068", "measure_voltage"),
        ("DS1054Z", "measure_vpp"),
        ("DP832", "measure_voltage"),
        ("DP832", "measure_current"),
    ),
    guided=True,
    parallel=True,
)
rendezvous = Barrier(3)
result = run(triple)
rendezvous = None
assert result["status"] == "success", (result, events)
assert events.count("close") == 3
assert sorted(e["index"] for e in events if isinstance(e, dict) and e.get("value") == 3.3) == [0, 1, 2, 3]
assert events.index(b"MEAS:VOLT? CH1\n") < events.index(b"MEAS:CURR? CH1\n")
