"""Bridge to the locally configured openEXP project. All public operations are typed."""

import json
import subprocess
from pathlib import Path
from threading import Lock, Thread
from time import monotonic, time
from uuid import uuid4

from . import instruments, bench_guard


def launch():
    python, code = instruments._paths()
    return [str(python), "-I", "-B", "-u", str(Path(__file__).with_name("bench_sdk.py")), str(code)]


def offline(data):
    try:
        result = subprocess.run(
            launch(),
            input=json.dumps(data, allow_nan=False).encode("ascii"),
            capture_output=True,
            check=False,
            timeout=30,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        answer = json.loads(result.stdout)
    except (OSError, subprocess.TimeoutExpired, json.JSONDecodeError):
        raise ValueError("无法读取 openEXP 工作块，请检查项目环境和版本。") from None
    if "error" in answer:
        raise ValueError(answer["error"])
    return answer


_guard = Lock()
_tickets = {}
_jobs = {}


def prepare(data):
    mode, plan = data.get("mode"), data.get("plan")
    if mode not in ("live", "demo") or not isinstance(plan, dict):
        raise ValueError("请检查联动计划。")
    spec = {"action": "preview", "mode": mode, "plan": plan}
    rows = offline(spec)["rows"]
    ticket = uuid4().hex
    with _guard:
        for k in list(_tickets):
            if monotonic() >= _tickets[k][0]:
                del _tickets[k]
        if len(_tickets) >= 8:
            del _tickets[next(iter(_tickets))]
        _tickets[ticket] = (monotonic() + 300, dict(spec, action="execute", reviewed=rows))
    return {"ticket": ticket, "rows": rows, "mode": mode}


class Job:
    def __init__(self, spec):
        self.spec = spec
        self.plan = spec["plan"]
        self.rows = spec["reviewed"]
        self.started = int(time() * 1000)
        self.id = uuid4().hex
        self.proc = None
        self.events = []
        self.lease = None
        self.stopping = False
        self.status = "running"
        self.message = ""

    def snapshot(self):
        return {
            "job": self.id,
            "started": self.started,
            "mode": self.spec["mode"],
            "events": list(self.events),
            "stopping": self.stopping,
            "status": self.status,
            "message": self.message,
        }

    def stop(self):
        if self.status == "running":
            self.stopping = True
            if self.proc and not self.proc.stdin.closed:
                self.proc.stdin.close()

    def run(self):
        result = {"status": "error", "message": "openEXP 未正常返回，请现场核对设备状态。"}
        try:
            with subprocess.Popen(
                launch(),
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            ) as proc:
                with _guard:
                    self.proc = proc
                    if self.stopping:
                        proc.stdin.close()
                if not proc.stdin.closed:
                    try:
                        proc.stdin.write(json.dumps(self.spec, allow_nan=False).encode("ascii") + b"\n")
                        proc.stdin.flush()
                    except (ValueError, OSError):
                        pass
                for line in proc.stdout:
                    item = json.loads(line)
                    if item.get("event"):
                        with _guard:
                            self.events.append(item)
                    elif "error" in item:
                        result = {"status": "error", "message": item["error"]}
                    elif "status" in item:
                        result = item
        except (OSError, ValueError, TypeError, AttributeError, subprocess.SubprocessError):
            result = {"status": "error", "message": "运行中断，请核对设备状态。"}
        finally:
            with _guard:
                self.status = (
                    "stopped" if self.stopping and result["status"] != "warning" else result["status"]
                )
                self.message = result.get("message", "")
                self.spec = {"mode": self.spec["mode"]}
            try:
                bench_guard.release(self.lease, self.status == "success")
            finally:
                instruments._BUSY.release()


def start(data):
    with _guard:
        k = data.get("ticket")
        item = _tickets.get(k) if isinstance(k, str) else None
        if not item or monotonic() >= item[0]:
            raise ValueError("确认已过期或已使用，请重新预览。")
        spec = item[1]
        if data.get("mode") != spec["mode"] or data.get("confirmed") is not True:
            raise ValueError("请确认完整的操作计划和运行模式。")
        if (
            spec["mode"] == "live"
            and any(r["sensitive"] for r in spec["reviewed"])
            and data.get("risk") != "已核对"
        ):
            raise ValueError("需再次确认敏感操作。")
        if not instruments._BUSY.acquire(blocking=False):
            raise ValueError("工作台正在采集，请等待释放。")
        job = Job(spec)
        if spec["mode"] == "live":
            try:
                job.lease = bench_guard.begin()
            except BaseException:
                instruments._BUSY.release()
                raise
        del _tickets[k]
        if len(_jobs) >= 12:
            del _jobs[next(iter(_jobs))]
        _jobs[job.id] = job
        worker = Thread(target=job.run, daemon=False)
        try:
            worker.start()
        except Exception:
            _jobs.pop(job.id, None)
            instruments._BUSY.release()
            bench_guard.release(job.lease, True)
            raise
        return job.snapshot()


def shutdown():
    with _guard:
        for job in _jobs.values():
            job.stop()


def last():
    with _guard:
        if not _jobs:
            return {}
        job = _jobs[next(reversed(_jobs))]
        return {"plan": job.plan, "rows": job.rows, "job": job.snapshot()}


_workbench = None


def workspace(data):
    global _workbench
    if data.get("confirmed") is not True:
        raise ValueError("请确认在本机打开 openEXP。")
    if not instruments._BUSY.acquire(blocking=False):
        raise ValueError("请先结束当前仪器操作。")
    try:
        with _guard:
            if _workbench and _workbench.poll() is None:
                raise ValueError("openEXP 已启动，请切换到原窗口。")
            python, code = instruments._paths()
            entry = (
                "import sys;sys.path.insert(0,sys.argv[1]);"
                "from detector_gui.__main__ import main;sys.exit(main([]))"
            )
            _workbench = subprocess.Popen(
                [str(python), "-I", "-B", "-c", entry, str(code)],
                cwd=code.parent,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            try:
                _workbench.wait(timeout=0.6)
            except subprocess.TimeoutExpired:
                return {"opened": True}
            raise ValueError("openEXP 已退出，请检查本机 Qt 依赖和项目配置。")
    finally:
        instruments._BUSY.release()


def request(data):
    action = data.get("action")
    if action == "interlock":
        return bench_guard.status(data.get("verified") == "已现场核对")
    if action == "last":
        return last()
    if action == "workspace":
        return workspace(data)
    if action in ("import", "export"):
        field = "plan" if action == "export" else "document"
        if not isinstance(data.get(field), dict):
            raise ValueError("缺少实验文件或方案。")
        return offline({"action": action, field: data[field]})
    if action == "diagnose":
        slots = data.get("slots")
        if not isinstance(slots, list) or len(slots) > 32 or not all(isinstance(s, dict) for s in slots):
            raise ValueError("请检查设备列表。")
        return offline({"action": "diagnose", "slots": slots})
    if action == "ports" and data.get("confirmed") is True:
        if not instruments._BUSY.acquire(blocking=False):
            raise ValueError("请先结束采集。")
        try:
            return offline({"action": "ports"})
        finally:
            instruments._BUSY.release()
    if action == "catalog":
        return offline({"action": "catalog"})
    if action == "preview":
        return prepare(data)
    if action == "start":
        return start(data)
    if action in ("status", "stop") and isinstance(data.get("job"), str):
        with _guard:
            job = _jobs.get(data["job"])
            if not job:
                raise ValueError("找不到本次运行，请确认服务和设备状态。")
            if action == "stop":
                job.stop()
            return job.snapshot()
    raise ValueError("未知的仪器管理操作。")
