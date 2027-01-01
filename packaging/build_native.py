"""Build the two desktop applications with the Windows .NET Framework C# compiler."""
from pathlib import Path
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
        for name in ("Desktop.cs", "Installer.cs", "probe.ico", *sdk):
            (work / name).write_bytes((CACHE / name).read_bytes())
        flags = [compiler, "/nologo", "/codepage:65001", "/target:winexe", "/platform:x64", "/optimize+",
                 "/win32icon:probe.ico", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll"]
        subprocess.run([*flags, *("/r:" + x for x in sdk), "/out:Probe.exe", "Desktop.cs"], cwd=work, check=True)
        subprocess.run([*flags, "/out:Install.exe", "Installer.cs"], cwd=work, check=True)
        for name in ("Probe.exe", "Install.exe"):
            (CACHE / name).write_bytes((work / name).read_bytes())
            print(name, (CACHE / name).stat().st_size, "bytes")


if __name__ == "__main__":
    build()
