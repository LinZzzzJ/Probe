"""Desktop-only update worker. No HTTP endpoint, command or URL supplied by the UI."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

HOST = Path(__file__).resolve().parents[1]
ORIGIN = "https://github.com/LinZzzzJ/Probe.git"
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def trial(folder):
    exe = folder / "Probe.exe"
    if not exe.is_file() or not (folder / "run.py").is_file():
        raise ValueError("新版缺少启动文件。")
    env = os.environ.copy()
    if not env.get("PROBE_TEST_PYTHON"):
        env.pop("PROBE_TEST_PYTHON", None)
    test = subprocess.run([exe, "--smoke"], cwd=folder, timeout=70, env=env,
                          stdin=subprocess.DEVNULL, creationflags=HIDDEN)
    if test.returncode:
        raise ValueError("新版试运行失败。请检查所选环境、WebView2 和 8746 端口。")


def git_exe():
    for var in ("ProgramFiles", "LOCALAPPDATA"):
        root = os.environ.get(var)
        if root:
            path = Path(root) / ("Programs" if var == "LOCALAPPDATA" else "") / "Git/cmd/git.exe"
            if path.is_file():
                return str(path)
    raise ValueError("未找到 Git for Windows。也可用原来的 Git 客户端拉取 main。")


def source(folder, executable):
    def git(*args):
        result = subprocess.run([executable, "-c", "core.hooksPath=NUL", "-c", "core.fsmonitor=false",
                                 "-c", "credential.helper=", *args],
                                cwd=folder, env=dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never"),
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=120, creationflags=HIDDEN)
        if result.returncode:
            raise ValueError("Git 操作未完成。请检查网络、分支历史和本地文件冲突。")
        return result.stdout.decode("utf8", "replace").strip()

    def head():
        if (git("rev-parse", "--show-prefix") or git("branch", "--show-current") != "main"
                or git("remote", "get-url", "origin").removesuffix(".git") != ORIGIN[:-4]):
            raise ValueError("仅支持官方 HTTPS 仓库的 main 分支。请使用原 Git 客户端更新。")
        if git("status", "--porcelain", "--untracked-files=no"):
            raise ValueError("有未提交的修改。请先自行保存或提交，再更新。")
        return git("rev-parse", "HEAD")

    old = head()
    git("fetch", "--no-tags", ORIGIN, "refs/heads/main")
    new = git("rev-parse", "--verify", "FETCH_HEAD^{commit}")
    if old == new:
        return False
    git("merge-base", "--is-ancestor", old, new)
    with tempfile.TemporaryDirectory(prefix="Probe-check-") as temp:
        archive = Path(temp) / "checkout.zip"
        git("archive", "--format=zip", "--output=" + str(archive), new)
        with zipfile.ZipFile(archive) as z:
            candidate = Path(temp) / "candidate"
            z.extractall(candidate)
        trial(candidate)
    if head() != old:
        raise ValueError("本地分支已变化，请重新检查。")
    git("merge", "--ff-only", "--no-overwrite-ignore", "--no-edit", new)
    return True


def portable():
    from server import updates
    version = (HOST / "version.txt").read_text()
    meta = updates.check({"action": "check"}, version)
    if not meta["newer"]:
        return False
    target = Path(os.environ["LOCALAPPDATA"]) / "Probe/app" / meta["version"]
    if target.exists():
        raise ValueError("目标目录已存在，未覆盖。")
    download = updates.check(dict(meta, action="download"), version)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        with open(download["path"], "rb") as f:
            if "sha256:" + hashlib.file_digest(f, "sha256").hexdigest() != meta["digest"]:
                raise ValueError("文件校验失败。")
            with zipfile.ZipFile(f) as z:
                z.extractall(temp)
        staged = Path(temp) / "Probe"
        if (staged / "version.txt").read_text() != meta["version"]:
            raise ValueError("版本校验失败。")
        trial(staged)
        staged.rename(target)
    key = hashlib.sha256(str(target).upper().encode()).hexdigest()[:24].upper()
    settings = target.parents[1] / "Environments" / key
    settings.mkdir(parents=True, exist_ok=True)
    (settings / "python.txt").write_text(os.environ.get("PROBE_TEST_PYTHON") or "embedded", encoding="utf8")
    print("新版已通过试运行。请从下列文件夹打开 Probe.exe，原版本仍保留。\n" + str(target))
    os.startfile(str(target))
    return True


if __name__ == "__main__":
    if sys.stdin.buffer.readline().strip() != b"start":
        sys.exit(1)
    sys.path.insert(0, str(HOST))
    try:
        if sys.argv[1] == "source":
            changed = source(Path(os.environ["PROBE_PROJECT_HOME"]), git_exe())
            if changed:
                print("源码已更新。请重新双击原目录的 Probe.exe。")
        else:
            changed = portable()
        if not changed:
            print("已是最新版本。")
        sys.exit(10 if changed else 0)
    except (OSError, ValueError, zipfile.BadZipFile, subprocess.TimeoutExpired) as err:
        print(str(err) if isinstance(err, ValueError) else "更新未完成，请检查网络、目录权限和磁盘空间。")
        sys.exit(1)
