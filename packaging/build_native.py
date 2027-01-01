"""Build the two desktop applications with the Windows .NET Framework C# compiler."""
from pathlib import Path
import json
import re
import os
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".tools/pack/native"


def build():
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    if not compiler.is_file():
        sys.exit("The Windows x64 .NET Framework compiler is required.")
    subprocess.run([sys.executable, "-B", ROOT / "packaging/build_portable.py", "--prepare-desktop",
                    *sys.argv[1:]], check=True)
    with TemporaryDirectory(prefix="ProbeCompiler-") as local:
        work = Path(local)
        sdk = ("Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll")
        for name in ("Desktop.cs", "Environment.cs", "ProcessGroup.cs", "Spatial.cs", "Installer.cs", "probe.ico", *sdk):
            (work / name).write_bytes((CACHE / name).read_bytes())
        version = json.loads((CACHE / "package.json").read_bytes())["version"]
        numeric = version.partition("-")[0]
        if not re.fullmatch(r"\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.[1-9]\d*)?", version, re.ASCII) or max(map(int, numeric.split("."))) > 65534:
            raise SystemExit("Invalid Windows version")
        info = ('using System.Reflection;\n'
                '[assembly: AssemblyProduct("Probe")]\n'
                f'[assembly: AssemblyInformationalVersion("{version}")]\n'
                f'[assembly: AssemblyVersion("{numeric}.0")]\n'
                f'[assembly: AssemblyFileVersion("{numeric}.0")]\n')
        flags = [compiler, "/nologo", "/codepage:65001", "/target:winexe", "/platform:x64", "/optimize+",
                 "/win32icon:probe.ico", "/r:Microsoft.CSharp.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll"]
        for source, name, title, refs in (("Desktop.cs", "Probe.exe", "Probe", sdk),
                                          ("Installer.cs", "Install.exe", "Probe Installer", ())):
            (work / "Version.cs").write_text(info + f'[assembly: AssemblyTitle("{title}")]\n', encoding="utf-8")
            subprocess.run([*flags, *("/r:" + x for x in refs), "/out:" + name, source, *(["Environment.cs","ProcessGroup.cs","Spatial.cs"] if sdk == refs else []), "Version.cs"],
                           cwd=work, check=True)
        for name in ("Probe.exe", "Install.exe"):
            (CACHE / name).write_bytes((work / name).read_bytes())
            print(name, (CACHE / name).stat().st_size, "bytes")


if __name__ == "__main__":
    build()
