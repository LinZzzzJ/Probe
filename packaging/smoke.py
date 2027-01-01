"""Run with an extracted Windows package's runtime/python.exe -I -B."""

import base64
import hashlib
from http.client import HTTPConnection
import json
from pathlib import Path
import re
import sys
from threading import Thread

import pypdf
import olefile
import run
from server import ai, instruments  # noqa: F401 — ensure imports work offline


def smoke():
    root = Path(sys.executable).resolve().parents[1]
    assert Path(run.__file__).resolve() == root / "run.py"
    assert pypdf.__version__ == "7.4.2"
    assert olefile.__version__ == "0.47" and Path(olefile.__file__).resolve().is_relative_to(root)
    assert sys.flags.isolated and sys.maxsize > 2**32
    assert not (root / ".openexp.local.json").exists(), "Use a fresh extract, without local configuration."

    if (root / "Probe.exe").exists():
        assert (root / "Install.exe").read_bytes()[:2] == b"MZ"
        assert (root / "WebView2Loader.dll").is_file()
        rows = (root / "package-files.txt").read_text().splitlines()
        for row in rows:
            digest, name = row.split("  ")
            assert hashlib.sha256((root / name).read_bytes()).hexdigest() == digest
        print("Verified desktop payload", len(rows), "files")
    with run.ProbeServer(("127.0.0.1", 0), run.Handler) as server:
        server.dev = False
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()

        def request(url, payload=None):
            conn = HTTPConnection("127.0.0.1", server.server_port, timeout=10)
            try:
                if payload is None:
                    conn.request("GET", url)
                else:
                    conn.request("POST", url, json.dumps(payload), {"Content-Type": "application/json"})
                response = conn.getresponse()
                data = response.read()
                assert response.status == 200, (url, response.status, data[:200])
                return data
            finally:
                conn.close()

        try:
            html = request("/")
            assert b"<html" in html.lower() and b'id="launch"' in html
            assert b'class="mark-stem"' in html and b'class="mark-pulse"' in html
            assets = root / "dist" / "assets"
            for prefix in ("index", "main"):
                for extension in ("css", "js"):
                    asset, = assets.glob(f"{prefix}-*.{extension}")
                    if prefix == "index":
                        assert asset.name.encode() in html
                    assert request("/assets/" + asset.name) == asset.read_bytes()
            entry = next(assets.glob("index-*.js")).read_bytes()
            for ext in ("js", "css"):
                name, = set(re.findall(rb"main-[\w-]+\." + ext.encode(), entry))
                assert (assets / name.decode()).is_file()
            assert (root / "CreateShortcut.cmd").is_file()
            assert request("/probe.ico") == (root / "public/probe.ico").read_bytes()
            assert request("/probe.png").startswith(b"\x89PNG")
            assert b"<svg" in request("/probe.svg")
            assert request("/favicon.ico") == request("/probe.ico")
            assert json.loads(request("/api/health"))["product"] == "Probe"
            assert request("/api/example") == (root / "examples/Pulse.zip").read_bytes()
            for names in (("Pulse.zip",), ("AltiumPulse.PcbDoc", "AltiumPulse.SchDoc"), ("AltiumPulse.xml",)):
                files = [{"name": name, "content": base64.b64encode(
                    (root / "examples" / name).read_bytes()).decode("ascii")} for name in names]
                board = json.loads(request("/api/import", {"files": files}))
                assert board["components"] and board["nets"]
                print(names[0], len(board["components"]), "components", len(board["nets"]), "nets")
        finally:
            server.shutdown()
            thread.join(timeout=3)
    print("Portable smoke test passed", sys.version.split()[0], "olefile", olefile.__version__)


if __name__ == "__main__":
    smoke()
