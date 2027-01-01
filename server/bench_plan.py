"""Convert a Probe station list into a validated openEXP experiment. No device I/O here."""

import math
import os
import re
from copy import deepcopy
from ipaddress import IPv4Address
from pathlib import Path
from shutil import which


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def validate_values(obj, depth=0):
    if depth > 18:
        raise ValueError("参数层级过深。")
    if isinstance(obj, dict):
        for k, v in obj.items():
            if not re.fullmatch(r"[A-Za-z0-9_ .:/+\-]{1,100}", k):
                raise ValueError("参数名无效。")
            validate_values(v, depth + 1)
    elif isinstance(obj, list):
        for v in obj:
            validate_values(v, depth + 1)
    elif isinstance(obj, str):
        if not obj.isprintable() or ";" in obj or len(obj) > 500:
            raise ValueError("操作参数不能包含控制字符、分隔符或过长文本。")
    elif obj is not None and not isinstance(obj, bool) and not number(obj):
        raise ValueError("数值须为有限数。")


def address(slot, driver, demo, index):
    port = driver["port"]
    if port == "本机":
        return ""
    if demo:
        return {
            "VISA": f"USB0::0xFFFF::0x0000::SIM{index}::INSTR",
            "串口": f"COM{index + 10}",
            "TCP": "192.0.2.10:7",
            "本机接口": "1@192.0.2.2:5500",
        }[port]
    value = slot.get("address")
    if not isinstance(value, str) or not value or len(value) > 300:
        raise ValueError("请在我的仪器中填入设备地址。")
    if port == "VISA":
        from detector_gui import bench_blocks

        return bench_blocks.address(value)
    if port == "串口" and not re.fullmatch(
        r"COM[1-9]\d{0,3}|/dev/(?:tty(?:USB|ACM|S)|cu\.)[a-zA-Z0-9_.-]+", value
    ):
        raise ValueError("请输入物理串口名。")
    if port in ("TCP", "本机接口"):
        interface, _, endpoint = value.rpartition("@")
        if (port == "本机接口" and not re.fullmatch(r"[1-9]\d{0,4}", interface)) or (
            port == "TCP" and "@" in value
        ):
            raise ValueError("请用 接口编号@目的IPv4:UDP端口 指定本机实验采集范围。")
        ip, _, num = endpoint.partition(":")
        if not num.isdecimal() or not 1 <= int(num) <= 65535:
            raise ValueError("请指定有效的 IPv4 和端口。")
        IPv4Address(ip)
    return value


def bind(draft, family, model, addr, demo):
    c = draft["connections"]
    if family == "scope":
        c.update(scope_resource=addr, scope_model=model)
    elif family in ("dm3068", "dg5351"):
        c[family + "_resource"] = addr
    elif family == "psu":
        if not addr.upper().startswith("USB"):
            raise ValueError("DPA932A 专用操作要求 USB VISA 地址。")
        c["psu"]["resource"] = addr
    elif family == "det":
        c["serial_port"] = addr
    elif family in ("bdm64", "bdm64et", "dps"):
        c[{"bdm64": "detector64", "bdm64et": "detector64et", "dps": "dps"}[family]]["serial_port"] = addr
    elif family == "clock":
        host, port = addr.split(":")
        c["clock"].update(ip=host, port=port)
    elif family == "capture":
        interface, destination = addr.split("@")
        ip, port = destination.split(":")
        tool = (
            os.getenv("PROBE_DUMPCAP")
            or which("dumpcap")
            or str(Path(os.getenv("ProgramFiles", "C:/Program Files")) / "Wireshark/dumpcap.exe")
        )
        if not demo and not Path(tool).is_file():
            raise ValueError("未安装本机 Wireshark dumpcap，请先配置 PROBE_DUMPCAP。")
        draft["capture"].update(dumpcap_path=tool, interface_id=interface, host_ip=ip, dst_port=port)


def script(plan, catalog, demo, *, enforce=True):
    from detector_gui import bench_blocks as blocks
    from detector_gui import experiment_model as exp
    from detector_gui import resources

    slots, steps = plan.get("slots"), plan.get("steps")
    if (
        not isinstance(slots, list)
        or not isinstance(steps, list)
        or not 1 <= len(steps) <= 128
        or len(slots) > 32
    ):
        raise ValueError("每轮需 1 至 128 步，最多 32 台仪器。")
    parallel = plan.get("parallel", False)
    if not isinstance(parallel, bool) or (
        parallel
        and (
            plan.get("guided") is not True
            or not 2 <= len({s["slot"] for s in steps}) <= 3
            or any(s.get("gate") is not None for s in steps)
        )
    ):
        raise ValueError("并发模式仅限两到三台有独立地址的引导测量，不支持顺序停止条件。")
    slotmap = {s["id"]: s for s in slots}
    if len(slotmap) != len(slots) or len({s["id"] for s in steps}) != len(steps):
        raise ValueError("设备或步骤编号重复。")
    drivers = {d["model"]: d for d in catalog["devices"]}
    draft = deepcopy(exp.DEFAULT_DRAFT)
    c = draft["connections"]
    for name in c:
        if name.startswith("enable_"):
            c[name] = False
    c["bench"] = {}
    graph = draft["graph"]
    rows, assigned, resources_in_use, ports = [], {}, {}, {}
    capturing = False
    for i, item in enumerate(steps):
        try:
            slot = slotmap[item["slot"]]
            model, key = slot["model"], item["op"]
            d = drivers[model]
            op = next((o for o in d["ops"] if o["key"] == key), None)
            if not op:
                raise ValueError("仪器与操作不匹配。")
            params = deepcopy(item["params"])
            if not isinstance(params, dict) or set(params) != set(op["params"]):
                raise ValueError("参数不匹配。")
            validate_values(params)
            if plan.get("guided"):
                permitted = {
                    "数字万用表": {"measure_voltage", "measure_resistance"},
                    "示波器": {"measure_frequency", "measure_vpp"},
                    "直流电源": {"measure_voltage", "measure_current"},
                }
                if (
                    op["mode"] != "query"
                    or key not in permitted.get(d["kind"], set())
                    or set(params) - {"channel"}
                    or len(steps) > 4
                ):
                    raise ValueError("引导模式只允许已登记的只读测量。")
                if any(s.get("op") == "measure_resistance" for s in steps) and len(steps) > 1:
                    raise ValueError("电阻检查必须在确认断电后单独执行。")
            if enforce and not demo and op["sensitive"]:
                from bench_guard import check_output

                check_output(model, d["kind"], key, params, slot.get("bounds"))
            addr = address(slot, d, demo, slots.index(slot))
            if addr and resources_in_use.setdefault(resources.canonical(addr), slot["id"]) != slot["id"]:
                raise ValueError("两台设备使用相同的连接地址。")
            commands = []
            if op["mode"] != "native":
                args = {
                    "model": model,
                    "action": key,
                    "channel": params.get("channel", 1),
                    "value": params.get("value"),
                }
                commands = list(blocks.validate(args))
                tag = "bench_%012x" % (slots.index(slot) + 1)
                c["bench"][tag] = {"model": model, "address": addr, "enabled": True}
                node = exp.graph_node("flow.extension")
                node["params"] = {"name": blocks.KEY, "address": addr, "arguments": args, "slot": tag}
                family = "bench"
            else:
                family = key.partition(".")[0]
                if family == "dg5251":
                    if key == "dg5251.set_sine" and (
                        not all(number(v) for v in params.values())
                        or params["freq_hz"] <= 0
                        or params["amp_vpp"] <= 0
                    ):
                        raise ValueError("频率和峰峰值必须为正，偏置必须为有限数。")
                    if key == "dg5251.output" and type(params["enable"]) is not bool:
                        raise ValueError("请明确选择输出状态。")
                    node = exp.graph_node("flow.extension")
                    node["params"] = {
                        "name": "probe.dg5251",
                        "address": addr,
                        "arguments": {"op": key, "params": params},
                    }
                else:
                    if (
                        family not in ("flow", "data")
                        and assigned.setdefault(family, slot["id"]) != slot["id"]
                    ):
                        raise ValueError(
                            "本轮专用驱动同一类型限一台，其他设备请用通用 VISA 操作或拆分执行。"
                        )
                    bind(draft, family, model, addr, demo)
                    if family == "data" and not re.fullmatch(
                        r"captures/[A-Za-z0-9_-]{1,96}\.json", str(params["path"])
                    ):
                        raise ValueError(
                            "保存路径仅可用 captures/文件名.json，文件名使用字母、数字、下划线或短横线。"
                        )
                    if key == "scope.save_waveform" and params["output_dir"] != "captures":
                        raise ValueError("波形请保存至本轮 captures 目录。")
                    if family == "capture":
                        if (key == "capture.start") == capturing:
                            raise ValueError("请先启动采集，等待或停止后再开启下一段。")
                        capturing = not capturing
                    node = exp.graph_node(key)
                    node["params"] = params
            if addr and ports.setdefault(slot["id"], family) != family:
                raise ValueError("同一台设备请选择同一驱动入口，避免重复打开连接。")
            node.update(id=f"step{i + 1:03d}", position=[float(i * 240), 60.0])
            if graph["nodes"]:
                graph["edges"].append(exp.graph_edge(graph["nodes"][-1]["id"], node["id"]))
            graph["nodes"].append(node)
            gate = item.get("gate")
            if gate is not None and (
                not isinstance(gate, list)
                or len(gate) != 2
                or not all(number(v) for v in gate)
                or gate[1] < gate[0]
            ):
                raise ValueError("停止条件应为有效的上下限区间。")
            rows.append(
                {
                    **({"parallel": True} if parallel else {}),
                    "index": i,
                    "node": node["id"],
                    "model": model,
                    "address": addr if not demo else "",
                    "label": op["label"],
                    "key": key,
                    "params": params,
                    "unit": op["unit"],
                    "gate": gate,
                    "sensitive": op["sensitive"],
                    "commands": commands,
                }
            )
        except (StopIteration, KeyError, TypeError, ValueError, OverflowError) as exc:
            raise ValueError(f"第 {i + 1} 步 · {exc}") from None
    if capturing:
        raise ValueError("采集后需要添加等待或停止工作块。")
    draft = exp.validate_draft(draft)
    blocks.requests(draft)
    resources.Pool().reserve("probe", resources.requested(draft), preview=True)
    return draft, rows
