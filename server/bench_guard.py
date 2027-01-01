"""Machine-local run interlock. A lost owner leaves a marker until an operator verifies the bench."""

import os
from contextlib import contextmanager
from pathlib import Path

MESSAGE = "上次实机操作未正常结束，请在仪器中心核对现场状态。"


def path():
    return Path.home() / "Probe" / "Runs" / "station.lock"


def claim():
    target = path()
    target.parent.mkdir(parents=True, exist_ok=True)
    fp = target.open("a+b", buffering=0)
    try:
        if os.name == "nt":
            import msvcrt

            fp.seek(0)
            msvcrt.locking(fp.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(fp.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        return fp
    except OSError:
        fp.close()
        raise ValueError("其他 Probe 窗口正在操作仪器。") from None


def pending(fp):
    return os.fstat(fp.fileno()).st_size > 0


def status(ack=False):
    try:
        with claim() as fp:
            if ack:
                fp.truncate(0)
                os.fsync(fp.fileno())
            return {"blocked": pending(fp), "busy": False}
    except ValueError:
        if ack:
            raise
        return {"blocked": False, "busy": True}


def begin():
    fp = claim()
    try:
        if pending(fp):
            raise ValueError(MESSAGE)
        fp.write(b"active")
        os.fsync(fp.fileno())
        return fp
    except BaseException:
        fp.close()
        raise


def release(fp, success):
    if fp is not None:
        with fp:
            if success:
                fp.truncate(0)
                os.fsync(fp.fileno())


@contextmanager
def single():
    with claim() as fp:
        if pending(fp):
            raise ValueError(MESSAGE)
        yield


def check_output(model, kind, key, params, limits):
    if kind not in ("电子负载", "直流电源", "波形发生器", "射频信号源"):
        return
    fields = {"voltage": "V", "current": "A", "power": "W", "amplitude_vpp": "Vpp", "amp_vpp": "Vpp"}
    field = {"set_voltage": "V", "set_current": "A", "set_power": "W"}.get(key)
    if field:
        fields["value"] = field
    import math

    for name, unit in fields.items():
        if name not in params:
            continue
        limit = limits.get(unit) if isinstance(limits, dict) else None
        value = params[name]
        if type(limit) not in (int, float) or not math.isfinite(limit) or limit <= 0:
            raise ValueError(f"请在我的仪器设置 {model} 的 {unit} 指令上限。")
        if type(value) not in (int, float) or not math.isfinite(value) or abs(value) > limit:
            raise ValueError(f"{model} 指令超过人工设定的 {limit} {unit} 上限。")
