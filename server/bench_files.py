"""Round-trip fixed, sequential openEXP experiments through its public file API."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from bench_plan import script
from bench_sdk import NATIVE


def export_file(plan, catalog):
    from detector_gui import experiment_model as exp

    if plan.get("parallel"):
        raise ValueError("顺序文件无法保留并发语义。")
    if any(s.get("gate") is not None or s["op"].startswith("dg5251.") for s in plan["steps"]):
        raise ValueError("openEXP 实验无法保留 Probe 的停止区间或 DG5251 专用扩展。请改用 Probe 方案。")
    data, _ = script(plan, catalog, False, enforce=False)
    with TemporaryDirectory() as folder:
        path = Path(folder) / "experiment.json"
        exp.save_experiment(path, data)
        return {"document": json.loads(path.read_text("utf-8-sig"))}


def binding(family, data):
    c, cap = data["connections"], data["capture"]
    model = NATIVE[family][-1][0]
    if family in ("scope", "dm3068", "dg5351"):
        return (c["scope_model"] if family == "scope" else model, c[family + "_resource"])
    if family == "psu":
        return model, c["psu"]["resource"]
    if family == "det":
        return model, c["serial_port"]
    if family in ("bdm64", "bdm64et", "dps"):
        return model, c[{"bdm64": "detector64", "bdm64et": "detector64et", "dps": "dps"}[family]][
            "serial_port"
        ]
    if family == "clock":
        return model, f"{c['clock']['ip']}:{c['clock']['port']}"
    if family == "capture":
        return model, f"{cap['interface_id']}@{cap['host_ip']}:{cap['dst_port']}"
    return model, ""


def import_file(document, catalog):
    from detector_gui import bench_blocks as blocks
    from detector_gui import experiment_model as exp

    with TemporaryDirectory() as folder:
        path = Path(folder) / "experiment.json"
        path.write_text(json.dumps(document, allow_nan=False), encoding="utf8")
        data = exp.load_experiment(path)
    graph = data["graph"]
    message = "含分支、循环、变量、保护、清理或扩展的实验请在 openEXP 原工作台打开。"
    if (
        data["cleanup"]
        or any(graph["metadata"].get(k) for k in ("shared_resources", "variables", "protection"))
        or any(n.get("rule") for n in graph["nodes"])
    ):
        raise ValueError(message)
    ordered = exp.validate_graph(graph)
    chain = [(a.id, b.id) for a, b in zip(ordered.nodes, ordered.nodes[1:])]
    if len(ordered.edges) != len(chain) or any(
        e.edge_type != "normal" or e.scans or e.loop_count or (e.source, e.target) not in chain
        for e in ordered.edges
    ):
        raise ValueError(message)
    blocks.requests(data)
    devices = {d["model"]: d for d in catalog["devices"]}
    slots, steps, families = {}, [], set()
    for n in ordered.nodes:
        key, params = n.kind, n.params
        if key == "flow.extension":
            if params["name"] != blocks.KEY:
                raise ValueError(message)
            args = params["arguments"]
            model, key, addr = args["model"], args["action"], params["address"]
            op = next(o for o in devices[model]["ops"] if o["key"] == key)
            params = {k: args[k] for k in op["params"]}
        else:
            family = key.partition(".")[0]
            families.add(family)
            model, addr = binding(family, data)
        if (model, addr) not in slots:
            slots[model, addr] = {"id": uuid4().hex, "name": model, "model": model, "address": addr}
        steps.append({"id": uuid4().hex, "slot": slots[model, addr]["id"], "op": key, "params": params})
    plan = {"slots": list(slots.values()), "steps": steps}
    compiled, _ = script(plan, catalog, False, enforce=False)
    # Do not silently change port verification, custom timeouts or capture filters.
    for family in families:
        keys = {
            "det": ["baudrate", "timeout_s", "verify_uart", "verify_spi"],
            "bdm64": ["detector64"],
            "bdm64et": ["detector64et"],
            "clock": ["clock"],
            "psu": ["psu"],
            "dps": ["dps"],
        }.get(family, [])
        if any(data["connections"][k] != compiled["connections"][k] for k in keys):
            raise ValueError("实验含自定义连接或校验设置，请使用 openEXP 原工作台。")
        if family == "capture" and any(
            data["capture"][k] != v for k, v in compiled["capture"].items() if k != "dumpcap_path"
        ):
            raise ValueError("实验含自定义采集设置，请使用 openEXP 原工作台。")
    return {"plan": plan}
