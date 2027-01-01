"""One-shot, operator-confirmed readings through openEXP's trusted bench blocks."""

import json
import math
import os
from pathlib import Path
import subprocess
import sys
from threading import Event, Lock

_CONFIG = Path(__file__).resolve().parents[1] / ".openexp.local.json"
_METERS = ("DM3068", "DM3058", "DM3058E")
_SCOPES = ("DS1054Z", "DS1104Z", "DS1074Z")
_MODELS = _METERS + _SCOPES
# Trusted action names, units and required openEXP panel guards. No raw command API.
_QUANTITIES = {
    "dc_voltage": ("measure_voltage", "V", "function_DCV"),
    "resistance": ("measure_resistance", "Ω", "function_2WR"),
    "frequency": ("measure_frequency", "Hz", "function_FREQ"),
}
_SCOPE_QUANTITIES = {
    "frequency": ("measure_frequency", "Hz", "FREQ"),
    "peak_to_peak": ("measure_vpp", "V", "VPP"),
}
_BUSY = Lock()


def _options(model):
    return _SCOPE_QUANTITIES if model in _SCOPES else _QUANTITIES


def _paths():
    """Only local setup may choose executable code. Never accept paths over HTTP."""
    configured_root = os.getenv("PROBE_OPENEXP_ROOT")
    options = {}
    if not configured_root and _CONFIG.is_file():
        config = json.loads(_CONFIG.read_text(encoding="utf-8-sig"))
        options = config.get("windows" if os.name == "nt" else "linux", {}) if isinstance(config, dict) else {}
        if not isinstance(options, dict):
            raise ValueError("请检查 .openexp.local.json 的系统配置。")
    root = Path(configured_root or options.get("root") or "")
    if not root.is_absolute():
        raise ValueError("请设置 PROBE_OPENEXP_ROOT，指向可信的 openEXP 仓库。")
    source = root / "source"
    code = source / "code"
    if not (code / "detector_gui/bench_blocks.py").is_file():
        raise ValueError("请检查 openEXP 目录及版本，需要带多品牌仪器工作块的源码。")
    default = source / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    python = Path(os.getenv("PROBE_OPENEXP_PYTHON") or options.get("python") or default)
    if not python.is_absolute() or not python.is_file():
        raise ValueError("未找到 openEXP 环境，请设置 PROBE_OPENEXP_PYTHON。")
    return python, code


def _request(payload):
    if not isinstance(payload, dict) or payload.get("confirmed") is not True:
        raise ValueError("每次读数前请确认仪表、测点、接线和面板模式。")
    model, quantity = payload.get("model"), payload.get("quantity")
    if model not in _MODELS or quantity not in tuple(_options(model)):
        raise ValueError("该仪表或测量项尚未接入。")
    fields = {"model", "quantity", "resource", "confirmed"}
    if model in _SCOPES:
        fields.add("channel")
        channel = payload.get("channel")
        if type(channel) is not int or not 1 <= channel <= 4:
            raise ValueError("请选择示波器通道 CH1 至 CH4。")
    if set(payload) != fields:
        raise ValueError("请检查当前仪器的测量参数。")
    addr = payload["resource"]
    if not isinstance(addr, str) or not 1 <= len(addr) <= 300 or not addr.isprintable():
        raise ValueError("请填写完整的 VISA 资源地址。")
    return payload


def _run(payload):
    try:
        python, code = _paths()
        result = subprocess.run(
            [str(python), "-I", "-B", str(Path(__file__).resolve()), str(code)],
            input=json.dumps(payload).encode("ascii"),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if result.returncode:
            raise RuntimeError("openEXP 解释器运行失败，请检查本机环境。")
        response = json.loads(result.stdout)
    except subprocess.TimeoutExpired:
        raise RuntimeError("openEXP 等待超时，请核对设备状态和连接。") from None
    except (TypeError, OSError, json.JSONDecodeError, UnicodeError):
        raise RuntimeError("无法运行 openEXP，请检查本地路径、配置和 Python 环境。") from None
    if "error" in response:
        raise RuntimeError(response["error"])
    return response


def status() -> dict:
    """Inspect driver capabilities only. Never scan or open a resource."""
    try:
        return _run(None)
    except (RuntimeError, ValueError) as exc:
        return {"available": False, "message": str(exc), "models": []}


def measure(payload: dict) -> dict:
    request = _request(payload)
    if not _BUSY.acquire(blocking=False):
        raise RuntimeError("已有测量正在进行，请等本次读数结束。")
    try:
        from .bench_guard import single
        with single():
            return _run(request)
    finally:
        _BUSY.release()


def _supported(profiles, model, quantity):
    action, unit, guard = _options(model)[quantity]
    profile = profiles.PROFILES.get(model)
    op = profile.actions.get(action) if profile else None
    if not op or op.mode != "query" or op.unit != unit:
        return False
    if model in _SCOPES:
        if not op.uses_channel or op.is_write or op.before or profile.channels != 4:
            return False
        # Only the trusted two-query plan, with all four channel bindings verified.
        for channel in range(1, 5):
            plan = profiles.preview(model, action, channel)
            if (len(plan) != 2 or plan[0] != "*IDN?"
                    or plan[1].count("?") != 1 or ";" in plan[1] or not plan[1].isprintable()
                    or not plan[1].endswith(f"? {guard},CHAN{channel}")):
                return False
        return True
    if op.uses_channel:
        return False
    # openEXP flags some measurement queries as state-sensitive. Require its
    # matching panel guard and a single query at each step, even on SDK upgrades.
    if len(op.before) != 1 or op.before[0][1] != guard:
        return False
    plan = profiles.preview(model, action)
    return len(plan) == 3 and all(
        cmd.endswith("?") and cmd.isprintable() and ";" not in cmd for cmd in plan
    )


def _sdk_call(payload, blocks, profiles):
    if payload is None:
        models = []
        for model in _MODELS:
            items = [q for q in _options(model) if _supported(profiles, model, q)]
            if items:
                models.append({"id": model, "label": f"RIGOL {model}", "quantities": items,
                               "kind": "scope" if model in _SCOPES else "meter",
                               "channels": profiles.PROFILES[model].channels})
        if not models:
            raise RuntimeError("当前 openEXP 缺少兼容的仪器查询功能。")
        return {"available": True, "message": "openEXP 已就绪 · 未连接仪器", "models": models}

    data = _request(payload)
    model, quantity = data["model"], data["quantity"]
    if not _supported(profiles, model, quantity):
        raise ValueError("当前 openEXP 无法核验该测量项。")
    action, unit, _ = _options(model)[quantity]
    args = {"model": model, "action": action, "channel": data.get("channel", 1), "value": None}
    blocks.validate(args)
    address = blocks.address(data["resource"])
    block = blocks.authorized_block({blocks.signature(address, args)})
    device = block.factory(address)
    try:
        device.connect()
        # openEXP checks the identity and, for meters, the panel function.
        result = block.execute(device, args, Event())
    finally:
        device.disconnect()
    value = result["value"]
    if (result["model"] != model or result["unit"] != unit or result["action"] != action
            or type(value) not in (int, float) or not math.isfinite(value)):
        raise ValueError("仪表返回的型号、单位或数值无效。")
    reading = {"model": model, "quantity": quantity, "value": value, "unit": unit,
               "identity": result["idn"]}
    if model in _SCOPES:
        if result["channel"] != data["channel"] or value < 0:
            raise ValueError("示波器通道不符或读数无效。")
        reading["channel"] = result["channel"]
    return reading


def _trace_request(data):
    if (not isinstance(data, dict) or set(data) != {"resource","model","channel","confirmed","wave"}
        or data["model"] not in ("MSO54", "MSO64") or data["confirmed"] is not True or data["wave"] is not True
        or type(data["channel"]) is not int or not 1 <= data["channel"] <= 4
        or not isinstance(data["resource"], str) or not 1 <= len(data["resource"]) <= 300 or not data["resource"].isprintable()):
        raise ValueError("请核对 MSO 型号、通道、地址和传输设置。")
    return data


def waveform(payload):
    data = _trace_request(payload)
    if not _BUSY.acquire(blocking=False):
        raise RuntimeError("已有测量正在进行。")
    try:
        from .bench_guard import single
        with single():
            return _run(data)
    finally:
        _BUSY.release()


def _read_trace(payload, blocks, sdk):
    data = _trace_request(payload)
    model, channel = data["model"], data["channel"]
    address = blocks.address(data["resource"])
    factory = sdk.MSO54 if model == "MSO54" else sdk.MSO64
    scope = factory(resource_name=address, timeout_s=20.0)
    try:
        scope.connect()
        identity = [s.strip().upper() for s in scope.identify().split(",")]
        if identity[:2] != ["TEKTRONIX", model]:
            raise ValueError("设备身份与所选示波器不符。")
        if not 2 <= scope.get_record_length() <= 250000:
            raise ValueError("请先在仪器面板将记录长度设在 2 至 250000 点内。")
        state = scope.get_acquisition_state()
        trigger = scope.get_trigger_state()
        scale = float(scope.get_channel_scale(channel))
        t, v = scope.read_waveform(channel)
        if len(t) != len(v) or not 2 <= len(t) <= 250000 or not 0 < scale < 1e12:
            raise ValueError("示波器采样长度或量程异常。")
        t, v = list(map(float, t)), list(map(float, v))
        if (not all(math.isfinite(x) for x in t+v)
                or any(a >= b for a,b in zip(t,t[1:]))):
            raise ValueError("波形包含无效采样或时间轴。")
        return dict(t=t, v=v, state=state, trigger=trigger, scale=scale, model=model, channel=channel)
    finally:
        scope.disconnect()


if __name__ == "__main__":
    # Isolate openEXP's Python dependencies. Use ASCII JSON on both Windows and Linux.
    try:
        sys.path.insert(0, sys.argv[1])
        import pyvisa
        import instrument_control
        from detector_gui import bench_blocks, bench_profiles

        data = json.load(sys.stdin.buffer)
        if isinstance(data, dict) and data.get("wave") is True:
            reply = _read_trace(data, bench_blocks, instrument_control)
        else:
            reply = _sdk_call(data, bench_blocks, bench_profiles)
    except ImportError:
        reply = {"error": "openEXP SDK 导入失败，请检查源码版本、PyVISA、NumPy 和 pyserial。"}
    except ValueError as exc:
        reply = {"error": str(exc)[:250]}
    except Exception:
        reply = {"error": "openEXP 读数失败，请检查 VISA 驱动、地址、仪器占用和连接状态。"}
    print(json.dumps(reply, allow_nan=False))
