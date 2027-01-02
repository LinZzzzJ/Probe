"""Run on Windows x64 after building the checkout launcher, without project packages."""
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
import venv

ROOT = Path(__file__).resolve().parents[1]


def listening():
    with socket.socket() as sock:
        sock.settimeout(.1)
        return sock.connect_ex(("127.0.0.1", 8746)) == 0


def check(folder, python):
    assert not listening(), "Test port 8746 is in use"
    env = os.environ.copy()
    env.pop("PROBE_TEST_PYTHON", None)
    env["PROBE_TEST_SPACE"] = "1"
    if python:
        env["PROBE_TEST_PYTHON"] = str(python)
    with subprocess.Popen([folder / "Probe.exe", "--smoke"], cwd=folder, env=env,
                          creationflags=subprocess.CREATE_NO_WINDOW) as app:
        seen = False
        while app.poll() is None:
            seen = seen or listening()
            time.sleep(.08)
        assert app.returncode == 0 and seen, (app.returncode, python, seen)
    assert not listening(), "Managed port still open"
    print("Opened and closed:", python or "embedded")


if __name__ == "__main__":
    if sys.platform != "win32":
        sys.exit("Run with Windows Python.")
    with TemporaryDirectory(prefix="Probe test ") as temp:
        folder = Path(temp) / "源码 副本"
        folder.mkdir()
        for name in ("Probe.exe", "run.py"):
            shutil.copyfile(ROOT / name, folder / name)
        for name in ("server", "examples"):
            shutil.copytree(ROOT / name, folder / name, ignore=shutil.ignore_patterns("__pycache__", "*.local.*"))
        check(folder, None)
        custom = Path(temp) / "测试 环境"
        venv.EnvBuilder(with_pip=False).create(custom)
        check(folder, custom / "Scripts/python.exe")
        assert not (folder / "Probe.lnk").exists(), "Smoke mode modified the checkout"
