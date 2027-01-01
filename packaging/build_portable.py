"""Build the Windows x64 ZIP from approved files and digest-pinned upstream archives."""

import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".tools/pack"
PYTHON = (
    "https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip",
    "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964",
)
OLEFILE = (
    "https://files.pythonhosted.org/packages/17/d3/b64c356a907242d719fc668b71befd73324e47ab46c8ebbbede252c154b2/olefile-0.47-py2.py3-none-any.whl",
    "543c7da2a7adadf21214938bb79c83ea12b473a4b6ee4ad4bf854e7715e13d1f",
)

PDF = ("https://files.pythonhosted.org/packages/22/9e/d1dfa9f3fe72390050fff365c34137aab93f9d46771046fdd33ba0281ada/pypdf-7.4.2-py3-none-any.whl",
       "50c057d2928b337757944aff50d9da4f72666381f9f94f3684f490f1380bd3f7")

WEBVIEW = (
    "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg",
    "ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74",
)


def webview(offline):
    with dependency(*WEBVIEW, offline) as sdk:
        files = {name.split("/")[-1]: sdk.read(name) for name in (
            "lib/net462/Microsoft.Web.WebView2.Core.dll",
            "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
            "runtimes/win-x64/native/WebView2Loader.dll",
        )}
        for name in ("LICENSE.txt", "NOTICE.txt"):
            files["licenses/WebView2-" + name] = sdk.read(name)
    return files


def native_inputs():
    return ("packaging/Environment.cs","packaging/ProcessGroup.cs","packaging/Desktop.cs", "packaging/Spatial.cs", "packaging/Installer.cs", "packaging/build_native.py", "public/probe.ico", "package.json")


def desktop(files, version, offline):
    from qt_runtime import bundle
    bundle(files, read, dependency, offline)
    files.update(webview(offline))
    for name in native_inputs():
        if read(name) != (CACHE / "native" / Path(name).name).read_bytes():
            raise SystemExit("Recompile native components before packaging.")
    for name in ("Probe.exe", "Install.exe"):
        data = read(".tools/pack/native/" + name)
        if not data.startswith(b"MZ"):
            raise SystemExit("Invalid executable " + name)
        files[name] = data
    files["version.txt"] = version.encode("ascii")
    manifest = "".join(hashlib.sha256(data).hexdigest() + "  " + name + "\n"
                       for name, data in sorted(files.items()))
    files["package-files.txt"] = manifest.encode("utf-8")


# No directory copy, tracked-tree export or recursive glob. New files need review.
APP = (
    "run.py", "CHANGELOG.md","server/desktop_update.py",
    "server/bench_guard.py", "server/bench_files.py", "server/bench_plan.py", "server/bench_run.py", "server/bench.py", "server/bench_sdk.py", "server/updates.py", "server/study.py", "server/library.py", "server/__init__.py", "server/ai.py", "server/instruments.py", "server/eda.py",
    "server/altium.py", "server/eda_kicad.py", "server/eda_easyeda.py", "server/eda_model.py",
    "examples/AltiumPulse.PcbDoc", "examples/AltiumPulse.SchDoc", "examples/AltiumPulse.xml",
    "examples/Lid.stl", "examples/Pulse.kicad_pcb", "examples/Pulse.kicad_sch",
    "docs/guide.md", "docs/spatial.md", "docs/portable.md", "docs/altium.md", "docs/ai.md", "docs/import.md", "docs/mechanical.md", "docs/openexp.md",
    "plugins/kicad/probe_export.py", "plugins/kicad/README.md",
    "dist/index.html", "dist/probe.svg", "dist/probe.ico", "dist/probe.png",
    "public/probe.ico", "CreateShortcut.cmd",
)
LICENSES = {
    "fflate": "fflate/LICENSE",
    "zod": "zod/LICENSE",
    "react": "react/LICENSE",
    "react-dom": "react-dom/LICENSE",
    "scheduler": "scheduler/LICENSE",
    "lucide-react": "lucide-react/LICENSE",
    "three": "three/LICENSE",
    "occt-import-js": "occt-import-js/dist/license.occt-import-js.txt",
    "occt": "occt-import-js/dist/license.occt.txt",
}
SENSITIVE = re.compile(
    rb"(?i)(?:[a-z]:[\\/]+users[\\/]|/home/[a-z0-9_.-]+/|/mnt/[a-z]/|\\\\wsl\.localhost"
    rb"|-----BEGIN [A-Z ]*PRIVATE KEY|(?:sk-|ghp_|github_pat_)[a-z0-9_-]{24,})"
)
ASSET = re.compile(r"(?:benchFiles|schemas)-[a-zA-Z0-9_-]{8,}\.js|(?:index|main|archive|occt\.worker|occt-import-js|mechanical|three|artwork|vendor|Board)"
                   r"-[a-zA-Z0-9_-]{8,}\.(?:js|css|wasm)")


def dependency(url, expected, offline):
    target = CACHE / url.rsplit("/", 1)[1]
    if target.is_file():
        data = target.read_bytes()
    elif offline:
        raise SystemExit(f"Missing cached dependency: {target.name}")
    else:
        print(f"Downloading {target.name}")
        with urllib.request.urlopen(url, timeout=90) as response:
            data = response.read(96 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != expected:
        raise SystemExit(f"SHA-256 mismatch: {target.name}")
    if not target.exists():
        target.write_bytes(data)
    return zipfile.ZipFile(io.BytesIO(data))


def runtime(offline):
    with dependency(*PYTHON, offline) as python, dependency(*OLEFILE, offline) as ole:
        files = {"runtime/" + name: python.read(name) for name in python.namelist()}
        # Keep the embedded interpreter isolated, with just the Probe root added.
        files["runtime/python314._pth"] = b"python314.zip\r\n.\r\n..\r\n"
        for name in ("__init__.py", "olefile.py", "olefile2.py", "LICENSE.txt", "CONTRIBUTORS.txt"):
            files["runtime/olefile/" + name] = ole.read("olefile/" + name)
    with dependency(*PDF, offline) as pdf:
        for name in pdf.namelist():
            if re.fullmatch(r"pypdf/[a-zA-Z0-9_/]+\.py", name):
                files["runtime/" + name] = pdf.read(name)
        files["licenses/pypdf.txt"] = pdf.read("pypdf-7.4.2.dist-info/licenses/LICENSE")
    files["dependencies.zip"] = archive({key[8:]:value for key,value in files.items()
        if key.startswith(("runtime/pypdf/", "runtime/olefile/")) and key.endswith(".py")})
    return files


def archive(files):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as target:
        for name, data in sorted(files.items()):
            entry = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            target.writestr(entry, data, zipfile.ZIP_DEFLATED, compresslevel=9)
    return buffer.getvalue()


def read(name):
    path = ROOT / name
    if not path.is_file() or path.resolve() != path:
        raise SystemExit(f"Expected ordinary file: {name}")
    data = path.read_bytes()
    text = data
    if name == "docs/openexp.md":
        # These are the documented fictitious paths in the configuration example.
        text = text.replace(b"/home/me/.venvs/openexp", b"").replace(b"/mnt/d/work/openEXP", b"")
    if path.suffix not in (".wasm", ".stl") and SENSITIVE.search(text):
        raise SystemExit(f"Check for personal paths or credentials in {name}")
    return data


def application():
    files = {name: read(name) for name in APP}
    for name in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
        if (ROOT / name).exists():
            files[name] = read(name)
    for path in (ROOT / "dist/assets").iterdir():
        if not ASSET.fullmatch(path.name):
            raise SystemExit(f"Unexpected dist asset: {path.name}. Review the release allowlist.")
        name = "dist/assets/" + path.name
        files[name] = read(name)
    for path in re.findall(rb'["\']/assets/([^"\']+)["\']', files["dist/index.html"]):
        if "dist/assets/" + path.decode() not in files:
            raise SystemExit("Missing referenced Vite asset; rebuild dist.")
    if not any(name.endswith(".wasm") for name in files):
        raise SystemExit("Missing local STEP decoder; rebuild dist.")
    files["examples/Pulse.zip"] = archive({
        key.rsplit("/", 1)[1]: files[key] for key in ("examples/Pulse.kicad_pcb", "examples/Pulse.kicad_sch")
    })
    for name, source in LICENSES.items():
        files[f"licenses/{name}.txt"] = read("node_modules/" + source)
    for name in ("Probe.cmd", "START-HERE.txt"):
        data = read("packaging/" + name).replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        files[name] = data if name.endswith(".cmd") else data.decode("utf-8-sig").encode("utf-8-sig")
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="Use cached archives only.")
    parser.add_argument("--runtime-only", action="store_true", help="Prepare a local smoke-test runtime.")
    parser.add_argument("--desktop", action="store_true", help="Include compiled WinForms hosts.")
    parser.add_argument("--prepare-desktop", action="store_true", help="Stage sources and SDK for csc.")
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    if args.prepare_desktop:
        folder = CACHE / "native"
        folder.mkdir(exist_ok=True)
        for name, data in webview(args.offline).items():
            if name.endswith(".dll"):
                (folder / name).write_bytes(data)
        for name in native_inputs():
            (folder / Path(name).name).write_bytes(read(name))
        return
    files = runtime(args.offline)
    if args.runtime_only:
        for name, data in files.items():
            target = CACHE / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        print(CACHE / "runtime/python.exe")
        return
    version = json.loads(read("package.json"))["version"]
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?", version):
        raise SystemExit("Invalid package version.")
    files.update(application())
    if args.desktop:
        desktop(files, version, args.offline)
    output = CACHE / f"Probe-{version}-windows-x64.zip"
    data = archive({"Probe/" + name: content for name, content in files.items()})
    digest = hashlib.sha256(data).hexdigest()
    output.write_bytes(data)
    checksum = f"{digest}  {output.name}\n"
    output.with_suffix(".zip.sha256").write_bytes(checksum.encode("ascii"))
    print(checksum.strip(), f"\n{output} ({len(files)} files, {len(data):,} bytes)")


if __name__ == "__main__":
    main()
