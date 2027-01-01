"""Run only the reviewed, compiled plan. Hardware and synthetic paths are disjoint."""

import json
import os
import time
from dataclasses import asdict, is_dataclass
from pathlib import Path
from threading import Event, Thread

from bench_plan import number


def scalar(result):
    value = result.get("value") if isinstance(result, dict) else result
    return value if number(value) else None


def sample(row):
    unit = row["unit"]
    if row["key"] in ("idn", "scope.identify", "dm3068.identify"):
        return "演练 · " + row["model"]
    if row["key"] == "flow.wait":
        return {"seconds": row["params"]["seconds"]}
    if row["key"] == "measure_vpp":
        return 0.038
    if row["key"].startswith("set_") or not unit:
        return "模拟完成"
    return {
        "V": 3.302 if row["model"] != "DP832" else 5.01,
        "A": 0.047,
        "Hz": 1000.0,
        "Ω": 4700.0,
        "W": 0.235,
        "s": 0.001,
        "%": 50.1,
    }.get(unit, 1.0)


def result_text(value):
    if is_dataclass(value):
        value = asdict(value)
    return json.dumps(value, ensure_ascii=False, default=str, allow_nan=False)[:6000]


def caption(value):
    if isinstance(value, dict):
        item = value.get("value")
        if item is None:
            return str(value.get("status", "已返回结构化数据"))[:44]
        if isinstance(item, (list, tuple)):
            return " · ".join(str(v) for v in item)[:56]
        return str(item)[:56]
    if value is None:
        return "已完成"
    if isinstance(value, (str, bool)):
        return str(value)[:56]
    return "查看详情"


def complete(row, value, us, send):
    n, gate = scalar(value), row["gate"]
    bad = gate is not None and (n is None or not gate[0] <= n <= gate[1])
    send(
        {
            "event": "complete",
            "index": row["index"],
            "value": n,
            "detail": result_text(value),
            "at": int(time.time() * 1000),
            "label": caption(value),
            "us": int(us),
            "status": "limit" if bad else "done",
        }
    )
    if bad:
        reason = (
            "没有返回单一数值"
            if n is None
            else f"{n:g} {row['unit']} 超出 {gate[0]:g} – {gate[1]:g} {row['unit']}"
        )
        raise ValueError(f"第 {row['index'] + 1} 步 · {reason}，后续步骤已停止。")


def simulate(rows, send, cancel):
    for row in rows:
        send({"event": "start", "index": row["index"]})
        if cancel.wait(0.25):
            return {"status": "stopped"}
        complete(row, sample(row), 250000, send)
    return {"status": "success"}


def dg5251():
    from detector_gui.plugins import BlockPlugin
    from instrument_control import DG5251

    def run(device, args, cancel):
        raw = device.identify()
        fields = [s.strip().upper() for s in str(raw).split(",")]
        if len(fields) < 2 or fields[0] not in ("RIGOL", "RIGOL TECHNOLOGIES") or fields[1] != "DG5251":
            raise ValueError("DG5251 的设备标识不符。")
        if cancel.is_set():
            raise InterruptedError("已停止")
        if args["op"] == "dg5251.identify":
            return raw
        if args["op"] == "dg5251.set_sine":
            return device.set_sine(**args["params"])
        if args["op"] == "dg5251.output":
            return device.output(**args["params"])
        raise ValueError("未登记的操作。")

    return BlockPlugin("probe.dg5251", "DG5251", {}, run, lambda address: DG5251(resource_name=address))


def group_queries(plugin, draft, rows, send, cancel):
    """Independent controller-owned sessions. No resource can have two in-flight queries."""
    from concurrent.futures import ThreadPoolExecutor
    from threading import Lock
    from detector_gui import bench_blocks

    lanes = {}
    wire = Lock()
    faults = []
    for node, row in zip(draft["graph"]["nodes"], rows, strict=True):
        p = node["params"]
        if (
            node["kind"] != "flow.extension"
            or p["name"] != bench_blocks.KEY
            or node["id"] != row["node"]
            or not row.get("parallel")
            or row["gate"] is not None
        ):
            raise ValueError("未审核的并发测量。")
        device = plugin.factory(p["address"], p["slot"])
        lanes.setdefault(p["slot"], []).append((row, p, device))

    def emit(data):
        with wire:
            send(data)

    def acquire(lane):
        try:
            for row, p, device in lane:
                if cancel.is_set():
                    return
                device.connect()
                try:
                    emit({"event": "start", "index": row["index"]})
                    start = time.perf_counter_ns()
                    if cancel.is_set():
                        return
                    value = plugin.execute(device, p["arguments"], cancel)
                    elapsed = (time.perf_counter_ns() - start) // 1000
                    if scalar(value) is None:
                        raise ValueError("未收到有效的单值读数。")
                    complete(row, value, elapsed, emit)
                finally:
                    device.disconnect()
        except Exception as exc:
            with wire:
                if not cancel.is_set():
                    faults.append(str(exc)[:400] or "并发查询失败")
                cancel.set()

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(acquire, lanes.values()))
    if faults:
        return {"status": "error", "message": faults[0]}
    return {"status": "stopped" if cancel.is_set() else "success"}


def execute(draft, rows, send, cancel):
    from detector_gui import bench_blocks, native_operations, runtime
    from detector_gui import experiment_model as exp

    directory = (
        Path.home() / "Probe" / "Runs" / (time.strftime("%Y%m%d-%H%M%S") + "-" + os.urandom(4).hex())
    )
    directory.mkdir(parents=True, exist_ok=False)
    runtime.configure(directory)
    os.chdir(directory)
    mapping = {r["node"]: r for r in rows}

    def event(data):
        row = mapping.get(data.get("block"))
        if not row:
            return
        if data["event"] == "block_start":
            send({"event": "start", "index": row["index"]})
        if data["event"] == "block_complete":
            complete(row, data.get("result"), data.get("elapsed_us", 0), send)

    manager = exp.ExperimentConnectionController()
    try:
        approved, _ = bench_blocks.requests(draft)
        needs = any(
            node["kind"].partition(".")[0] not in ("data", "flow") for node in draft["graph"]["nodes"]
        ) or bool(draft["connections"].get("bench"))
        if cancel.is_set():
            return {"status": "stopped"}
        if needs:
            manager.connect_required_devices(draft)
        for key in ("psu", "scope", "dg5351", "dm3068"):
            device = getattr(manager, key)
            if device is not None:
                if (
                    key == "scope"
                    and getattr(device, "model_name", None) != draft["connections"]["scope_model"]
                ):
                    raise ValueError("示波器型号不匹配。")
                native_operations._verify_identity(key, device)
        connected = {
            key: getattr(manager, key)
            for key in (
                "detector",
                "detector64",
                "detector64et",
                "dps",
                "psu",
                "scope",
                "dm3068",
                "dg5351",
                "clock",
            )
        }
        connected["_blocks"] = {
            bench_blocks.KEY: bench_blocks.authorized_block(approved, manager.bench),
            "probe.dg5251": dg5251(),
        }
        send({"event": "ready", "folder": str(directory)})
        if rows[0].get("parallel"):
            answer = group_queries(connected["_blocks"][bench_blocks.KEY], draft, rows, send, cancel)
            answer["error"] = answer.get("message")
        else:
            engine = exp.ExperimentExecutor(draft, devices=connected, emit=event, cancel_event=cancel)
            answer = engine.run()
        result = {
            "status": answer["status"],
            "message": (answer.get("error") or " ".join(answer.get("cleanup_errors", [])))[:600],
        }
    finally:
        manager.disconnect_all()
    if manager.connected or manager.error:
        return {"status": "warning", "message": "连接未全部释放，请人工检查仪器状态。"}
    return result


def run(data, draft, rows, send):
    if data.get("reviewed") != rows:
        raise ValueError("工作块或操作计划已变化，请重新预览。")
    cancel = Event()

    def observe():
        try:
            os.read(0, 1)
        finally:
            cancel.set()

    Thread(target=observe, daemon=True).start()
    if data["mode"] == "demo":
        return simulate(rows, send, cancel)
    if data["mode"] != "live":
        raise ValueError("请指定运行模式。")
    return execute(draft, rows, send, cancel)
