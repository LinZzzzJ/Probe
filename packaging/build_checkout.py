"""Windows only. Wrap an already tested portable archive as a repository entry point."""
from pathlib import Path
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import zipfile

ROOT=Path(__file__).resolve().parents[1]
version=json.loads((ROOT/'package.json').read_bytes())['version']
archive=ROOT/'.tools/pack'/f'Probe-{version}-windows-x64.zip'
digest=hashlib.sha256(archive.read_bytes()).hexdigest()
with zipfile.ZipFile(archive) as z:
    assert z.read("Probe/version.txt").decode()==version
    assert z.read("Probe/run.py")== (ROOT/"run.py").read_bytes()
    assert z.read("Probe/dist/index.html")== (ROOT/"dist/index.html").read_bytes()
    manifest=hashlib.sha256(z.read("Probe/package-files.txt")).hexdigest()
with tempfile.TemporaryDirectory(prefix="ProbeBuild-") as tmp:
    local=Path(tmp)
    shutil.copyfile(archive,local/"payload.zip")
    shutil.copyfile(ROOT/"public/probe.ico",local/"probe.ico")
    cs=(ROOT/"packaging/Bootstrap.cs").read_text(encoding="utf-8")
    info='[assembly: AssemblyProduct("Probe")]\n[assembly: AssemblyVersion("'+version.partition('-')[0]+'.0")]\n[assembly: AssemblyInformationalVersion("'+version+'")]\n'
    cs=cs.replace('static class Bootstrap', info+'static class Bootstrap')
    (local/"Bootstrap.cs").write_text(cs.replace('@DIGEST@',digest).replace('@MANIFEST@',manifest),encoding='utf8')
    compiler=Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    subprocess.run([compiler,'/nologo','/target:winexe','/platform:x64','/codepage:65001','/optimize+',
        '/win32icon:probe.ico','/r:System.Windows.Forms.dll','/r:System.IO.Compression.dll',
        '/r:System.IO.Compression.FileSystem.dll','/resource:payload.zip,Probe.zip','/out:Probe.exe','Bootstrap.cs'],cwd=tmp,check=True)
    shutil.copyfile(local/'Probe.exe',ROOT/'Probe.exe')
print('Probe.exe',version,digest)
