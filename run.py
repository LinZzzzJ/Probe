"""Probe local workbench. The desktop window and the UI use the same loopback origin."""
import argparse
import base64
import binascii
import json
import mimetypes
import os
from pathlib import Path
import subprocess
import sys
import re
import socket
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, unquote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
VERSION = "2.0.0-rc.1"
DESKTOP = Path(os.environ.get("PROBE_DESKTOP_HOME", ROOT)).resolve()
STATIC = DESKTOP / 'dist'
if "PROBE_DESKTOP_HOME" in os.environ:
    sys.path.insert(1, str(DESKTOP / "dependencies.zip"))
MAX = 48 * 1024 * 1024
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/wasm", ".wasm")


def dispatch(path, data):
    if path == "/api/bench":
        from server import bench
        return bench.request(data)
    if path == "/api/updates":
        from server import updates
        return updates.check(data, VERSION)
    if path == "/api/library":
        from server import library
        return library.read(data)
    if path == "/api/ai":
        from server import ai
        return ai.ask(data)
    if path == "/api/waveform":
        from server import instruments
        return instruments.waveform(data)
    if path == "/api/measure":
        from server import instruments
        return instruments.measure(data)
    if path == "/api/import":
        from server import eda
        files = data.get("files")
        if not isinstance(files, list) or not 1 <= len(files) <= 64:
            raise ValueError("请一次选择 1 至 64 份文件")
        decoded = {}
        for item in files:
            if not isinstance(item, dict):
                raise ValueError("文件信息无效")
            name = item.get("name")
            if not isinstance(name, str) or not name or len(name) > 512 or name in decoded:
                raise ValueError("请检查文件名是否重复")
            try:
                decoded[name] = base64.b64decode(item.get("content"), validate=True)
            except (binascii.Error, TypeError, ValueError) as exc:
                raise ValueError("无法读取文件内容") from exc
        if len(decoded) == 1 and Path(name).suffix.lower() in (".csv", ".tsv"):
            from server.library import pin_board
            return pin_board(name, decoded[name])
        if any(Path(n).suffix.lower() in {'.xml','.ipc2581','.pcbdoc','.cspcbdoc','.schdoc','.prjpcb','.csschdoc'} for n in decoded):
            from server import altium
            return altium.parse_files(decoded)
        return eda.parse_files(decoded)
    raise ValueError("没有此接口")


class ProbeServer(ThreadingHTTPServer):
    """Own one loopback listener so subsequent launches can find the same service."""

    def server_bind(self):
        if os.name == "nt":
            # HTTPServer normally enables SO_REUSEADDR. Windows then lets a second
            # listener steal requests, bypassing the desktop launcher's reuse path.
            self.allow_reuse_address = False
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # No logging of project names, prompts or device data.

    def reply(self, code, value, mime="application/json; charset=utf-8"):
        body = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        worker = bool(re.fullmatch(r'/assets/occt\.worker-[a-z0-9A-Z_-]+\.js', self.path))
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-eval'; object-src 'none'" if worker else "default-src 'self'; img-src 'self' data: blob:; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'")
        # A missing bundle can become available on retry. Never cache a failed fetch.
        cacheable = code == 200 and not self.path.startswith("/api") and not mime.startswith("text/html")
        self.send_header("Cache-Control", "private, max-age=1800" if cacheable else "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authorized(self):
        port = self.server.server_port
        hosts = {f"localhost:{port}", f"127.0.0.1:{port}"}
        if self.server.dev:
            hosts.add("127.0.0.1:5173")
        host = self.headers.get("Host")
        return (host in hosts and self.headers.get("Origin", "http://" + host) == "http://" + host
                and self.headers.get("Sec-Fetch-Site") != "cross-site")

    def do_GET(self):
        if not self.authorized():
            return self.reply(403, {})
        path = unquote(urlsplit(self.path).path)
        if '\x00' in path or '\\' in path or ':' in path or path.startswith('//'):
            return self.reply(404, {})
        if path == "/api/status":
            from server import instruments
            return self.reply(200, instruments.status())
        if path == "/api/desktop-state" and getattr(self.server, "managed", False):
            from server import instruments
            from server import bench
            return self.reply(200, {"busy": instruments._BUSY.locked() or
                                    (bench._workbench is not None and bench._workbench.poll() is None)})
        if path == "/api/health":
            return self.reply(200, {"product": "Probe", "version":VERSION})
        if path == "/favicon.ico":
            path = "/probe.ico"
        if path == "/api/example":
            target = ROOT / "examples" / "Pulse.zip"
        else:
            # Serve only the generated UI files, even when the app is run from a share.
            if path not in {"/", "/index.html", "/probe.svg", "/probe.ico", "/probe.png"} and not re.fullmatch(
                r"/assets/[a-zA-Z0-9_.-]+\.(?:js|css|wasm)", path
            ):
                return self.reply(404, {})
            target = (STATIC / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
            if not target.is_relative_to(STATIC):
                return self.reply(404, {})
        if not target.is_file():
            return self.reply(404, {"error": "文件不存在"})
        return self.reply(200, target.read_bytes(), mimetypes.guess_type(target.name)[0] or "application/octet-stream")

    def do_POST(self):
        if not self.authorized() or self.headers.get_content_type() != "application/json":
            return self.reply(403, {"error":"只接受来自本机工作台的 JSON 请求"})
        try:
            self.connection.settimeout(25)
            size = int(self.headers.get('Content-Length', '0'))
            if size <= 0 or size > (MAX if self.path in ("/api/import","/api/library") else (3900000 if self.path in ("/api/ai","/api/bench") else 65536)):
                return self.reply(413, {"error":"请求过大或缺少内容"})
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError("请求格式无效")
            result = dispatch(self.path, body)
            self.reply(200, result)
        except (ConnectionError, TimeoutError):
            return
        except (ValueError, RuntimeError) as exc:
            self.reply(400, {"error": str(exc)[:500], **getattr(exc, 'usage', {})})
        except Exception:
            self.reply(500, {"error":"无法完成操作，请检查文件格式、SDK 和本机配置"})


def desktop(url):
    for folder in ('ProgramFiles(x86)', 'ProgramFiles','LOCALAPPDATA'):
        for name, exe in [('Microsoft/Edge', 'msedge'), ('Google/Chrome', 'chrome')]:
            if folder not in os.environ:
                continue
            path = Path(os.environ[folder]) / name / 'Application' / (exe+'.exe')
            if path.is_file():
                subprocess.Popen([str(path), '--app='+url, '--window-size=1480,960'])
                return
    webbrowser.open(url)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8739)
    parser.add_argument('--desktop', action='store_true')
    parser.add_argument('--dev', action='store_true', help='Also allow local Vite proxy')
    parser.add_argument('--managed', action='store_true', help='Exit when the desktop host closes stdin')
    args = parser.parse_args()
    if not args.dev and not (STATIC / "index.html").is_file():
        sys.exit("Missing dist. Run npm ci && npm run build first.")
    address = '127.0.0.1'
    url = f"http://{address}:{args.port}/"
    try:
        http = ProbeServer((address, args.port), Handler)
    except OSError:
        if args.desktop:
            try:
                with urlopen(url+'api/health', timeout=1) as r:
                    if json.load(r).get('product') == 'Probe':
                        desktop(url)
                        return
            except Exception:
                pass
        sys.exit("Port in use. Try --port 8740")
    http.dev = args.dev
    http.managed = args.managed
    print("Probe  " + url + "  (Ctrl+C to stop)", flush=True)
    if args.managed:
        def follow_parent():
            try:
                sys.stdin.buffer.read(1)
            finally:
                http.shutdown()
        threading.Thread(target=follow_parent, daemon=True).start()
    if args.desktop:
        threading.Timer(.2, desktop, (url,)).start()
    try:
        http.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        from server import bench
        bench.shutdown()
        http.server_close()
        if args.managed and bench.instruments._BUSY.acquire(timeout=3):
            bench.instruments._BUSY.release()


if __name__ == '__main__':
    main()
