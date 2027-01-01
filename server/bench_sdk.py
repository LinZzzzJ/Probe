"""Executed only by the trusted project interpreter. Never import user-provided modules."""

import json
import sys

NATIVE = {
    "scope": ("示波器", "VISA", 4, ("MSO54", "MSO64")),
    "psu": ("直流电源", "VISA", 3, ("DPA932A",)),
    "dm3068": ("数字万用表", "VISA", 1, ("DM3068",)),
    "dps": ("直流电源", "串口", 1, ("DPS-6005DU",)),
    "dg5351": ("波形发生器", "VISA", 1, ("DG5351",)),
    "det": ("探测器", "串口", 4, ("BDM_36A8ET",)),
    "bdm64": ("探测器", "串口", 1, ("BDM_64A8",)),
    "bdm64et": ("探测器", "串口", 16, ("BDM_64A8ET",)),
    "clock": ("时钟板", "TCP", 1, ("BDM_CLK_A_TEMP",)),
    "capture": ("采集", "本机接口", 1, ("UDP Capture",)),
    "flow": ("流程", "本机", 1, ("流程工具",)),
    "data": ("流程", "本机", 1, ("文件输出",)),
}
GENERATOR = {
    "identify": ("查询标识", {}),
    "set_sine": ("配置正弦波", {"freq_hz": 1000.0, "amp_vpp": 0.1, "offset_v": 0.0}),
    "output": ("切换输出", {"enable": False}),
}


def visa_op(model, p, name, a):
    from detector_gui import bench_profiles as profiles
    from detector_gui import operation_index as index

    params = {}
    if a.uses_channel:
        params["channel"] = 1
    options = {}
    if a.mode == "number":
        options["limits"] = [
            profiles.bounds(model, name, k + 1) for k in range(p.channels if a.uses_channel else 1)
        ]
        params["value"] = None
    elif a.mode == "choice":
        options["choices"] = list(a.choices)
        params["value"] = None
    return dict(
        key=name,
        label=a.label,
        group=index.group(p.kind, name, a.label),
        mode=a.mode,
        unit=a.unit,
        params=params,
        sensitive=bool(a.is_write or a.mode != "query"),
        **options,
    )


def native_op(key, title, params):
    from detector_gui import operation_index as index

    family, name = key.split(".", 1)
    passive = name == "identify" or name.startswith(("query_", "get_", "list_"))
    if key in ("flow.wait", "dps.measure", "dps.estimate_power") or key.startswith("psu.measure_"):
        passive = True
    unit = {
        "psu.measure_voltage": "V",
        "psu.measure_current": "A",
        "psu.measure_power": "W",
        "scope.measure_vpp": "V",
        "scope.measure_mean": "V",
        "scope.measure_rms": "V",
        "scope.measure_frequency": "Hz",
        "scope.measure_period": "s",
        "dps.estimate_power": "W",
        "dm3068.measure_frequency": "Hz",
        "dm3068.measure_voltage": "V",
        "dm3068.measure_resistance": "Ω",
    }.get(key, "")
    return {
        "key": key,
        "label": title,
        "params": params,
        "mode": "native",
        "sensitive": not passive,
        "group": index.group(family, name, title) or "专用操作",
        "unit": unit,
    }


def catalog():
    from detector_gui import bench_profiles as profiles
    from detector_gui import experiment_model as exp
    from instrument_control import DG5251

    devices = {}
    counts = {"visa": len(profiles.PROFILES), "actions": 0, "blocks": 0}
    for model, profile in profiles.PROFILES.items():
        ops = [visa_op(model, profile, name, op) for name, op in profile.actions.items()]
        counts["actions"] += len(ops)
        devices[model] = {
            "model": model,
            "brand": profile.brand,
            "kind": profile.kind,
            "family": profile.family,
            "channels": profile.channels,
            "port": "VISA",
            "ops": ops,
        }
    for code, (kind, port, channels, models) in NATIVE.items():
        ops = [
            native_op(k, title, params)
            for k, (_, title, params) in exp.BLOCKS.items()
            if k.startswith(code + ".") and k not in exp.DEPRECATED_BLOCKS and k != "flow.extension"
        ]
        counts["blocks"] += len(ops)
        for model in models:
            row = devices.setdefault(
                model,
                {
                    "model": model,
                    "brand": "openEXP",
                    "kind": kind,
                    "family": "专用驱动",
                    "channels": channels,
                    "port": port,
                    "ops": [],
                },
            )
            row["ops"].extend(ops)
    devices["DPA932A"].update(brand="RIGOL", family="DP932A · DPA932A 专用驱动")
    devices["DG5251"] = {
        "model": "DG5251",
        "brand": "openEXP",
        "kind": "波形发生器",
        "family": "专用驱动",
        "channels": 1,
        "port": "VISA",
        "ops": [
            native_op("dg5251." + k, title, params)
            for k, (title, params) in GENERATOR.items()
            if callable(getattr(DG5251, k, None))
        ],
    }
    counts["dedicated"] = len(devices["DG5251"]["ops"])
    return {"devices": list(devices.values()), "counts": counts}


def dependencies():
    """Inspect installed libraries only, never enumerate or open resources."""
    import os
    from importlib.util import find_spec
    from pathlib import Path
    from shutil import which

    visa = ""
    try:
        from pyvisa.ctwrapper.highlevel import IVIVisaLibrary

        if IVIVisaLibrary.get_library_paths():
            visa = "VISA"
        elif find_spec("pyvisa_py"):
            visa = "PyVISA-py"
    except (OSError, RuntimeError, ImportError, ValueError):
        visa = ""
    tool = (
        os.getenv("PROBE_DUMPCAP")
        or which("dumpcap")
        or str(Path(os.getenv("ProgramFiles", "C:/Program Files")) / "Wireshark/dumpcap.exe")
    )
    return {
        "visa": visa,
        "serial": bool(find_spec("serial")),
        "gui": bool(find_spec("PySide6")),
        "capture": Path(tool).is_file(),
    }


def diagnose(slots):
    from bench_plan import address
    from detector_gui.resources import canonical

    drivers = {d["model"]: d for d in catalog()["devices"]}
    deps, result, owners = dependencies(), [], {}
    for i, slot in enumerate(slots):
        try:
            d = drivers[slot["model"]]
            addr = address(slot, d, False, i)
            if addr:
                key = canonical(addr)
                owners.setdefault(key, []).append(i)
            issues = {
                "VISA": "缺少 VISA 后端" if not deps["visa"] else "",
                "串口": "缺少 pyserial" if not deps["serial"] else "",
            }
            result.append(issues.get(d["port"], ""))
        except (ValueError, TypeError, KeyError, OverflowError) as exc:
            result.append(str(exc)[:160] if isinstance(exc, ValueError) else "请核对型号与地址。")
    for group in owners.values():
        if len(group) > 1:
            for i in group:
                result[i] = "地址重复，请核对第 " + "、".join(str(j + 1) for j in group) + " 台。"
    return {"issues": result, "dependencies": deps}


def ports():
    import re

    found, messages = [], []
    try:
        from serial.tools import list_ports

        found.extend({"port": "串口", "value": p.device} for p in list_ports.comports())
    except (ImportError, OSError):
        messages.append("无法枚举串口。")
    try:
        import pyvisa

        manager = pyvisa.ResourceManager()
        try:
            for addr in manager.list_resources("USB?*::INSTR"):
                if re.fullmatch(r"USB[0-9]*::[A-Za-z0-9_.:-]+::INSTR", addr, re.I):
                    found.append({"port": "VISA", "value": addr})
        finally:
            manager.close()
    except (ImportError, OSError, RuntimeError, ValueError):
        messages.append("USB VISA 枚举不可用，请检查本机驱动。")
    return {"ports": found[:128], "messages": messages}


def process(data):
    if data["action"] == "diagnose":
        return diagnose(data["slots"])
    if data["action"] == "ports":
        return ports()
    if data["action"] == "catalog":
        return dict(catalog(), dependencies=dependencies())
    if data["action"] in ("import", "export"):
        from bench_files import export_file, import_file

        if data["action"] == "import":
            return import_file(data["document"], catalog())
        return export_file(data["plan"], catalog())
    if data["action"] in ("preview", "execute"):
        from bench_plan import script

        draft, rows = script(data["plan"], catalog(), data["mode"] == "demo")
        if data["action"] == "preview":
            return {"rows": rows}
        from bench_run import run

        return run(data, draft, rows, send)
    raise ValueError("不支持此操作。")


def send(obj):
    print(json.dumps(obj, ensure_ascii=True, allow_nan=False, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    from pathlib import Path

    sys.path.insert(0, sys.argv[1])
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    try:
        send(process(json.loads(sys.stdin.buffer.readline())))
    except ImportError:
        send({"error": "openEXP 缺少工作块模块或依赖。请使用包含多品牌仪器和专用工作块的版本。"})
    except (ValueError, KeyError, IndexError, TypeError, RuntimeError, OSError, ArithmeticError) as exc:
        send({"error": str(exc)[:390] or "无法读取仪器配置。"})
