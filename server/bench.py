"""Bridge to the locally configured openEXP project. All public operations are typed."""
import json
import subprocess
from pathlib import Path
from . import instruments


def launch():
    python, code = instruments._paths()
    return [str(python), "-I", "-B", "-u", str(Path(__file__).with_name("bench_sdk.py")), str(code)]


def offline(data):
    try:
        result = subprocess.run(launch(), input=json.dumps(data, allow_nan=False).encode("ascii"),
                                capture_output=True, timeout=30,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        answer = json.loads(result.stdout)
    except (OSError, subprocess.TimeoutExpired, json.JSONDecodeError):
        raise ValueError("无法读取 openEXP 工作块，请检查项目环境和版本。") from None
    if "error" in answer:
        raise ValueError(answer["error"])
    return answer


def request(data):
    if data.get("action") == "catalog":
        return offline({"action": "catalog"})
    raise ValueError("未知的仪器管理操作。")
