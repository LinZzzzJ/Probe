"""Explicit checks for public Probe releases. No installation or execution."""
import hashlib
import json
from pathlib import Path
import re
import threading
from urllib.request import build_opener, HTTPRedirectHandler, Request
from urllib.parse import urlsplit

REPO = "LinZzzzJ/Probe"
LATEST = "https://api.github.com/repos/" + REPO + "/releases/latest"
MAX_SIZE = 96 * 1024 * 1024
LOCK = threading.Lock()


class GitHubRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        dest = urlsplit(newurl)
        if dest.scheme != "https" or dest.netloc not in ("release-assets.githubusercontent.com", "objects.githubusercontent.com"):
            raise ValueError("下载地址异常，已停止。")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, limit):
    request = Request(url, headers={"User-Agent": "Probe-ReleaseCheck"})
    try:
        with build_opener(GitHubRedirect()).open(request, timeout=25) as response:
            data = response.read(limit + 1)
    except OSError:
        raise ValueError("连接 GitHub 失败，请稍后重试或查看发布页。") from None
    if len(data) > limit:
        raise ValueError("发布文件大小超出预期。")
    return data


def version(s):
    if isinstance(s, str) and re.fullmatch(r"(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}", s, re.ASCII):
        return tuple(map(int, s.split(".")))
    raise ValueError("无法识别发布版本。")


def check(payload, current):
    action = payload.get("action")
    if action not in ("check", "download"):
        raise ValueError("无效的更新操作。")
    if not LOCK.acquire(False):
        raise ValueError("另一项更新操作正在进行。")
    try:
        meta = json.loads(fetch(LATEST, 1024 * 1024))
        if meta.get("draft") or meta.get("prerelease") or not meta["tag_name"].startswith("v"):
            raise ValueError("没有稳定版本。")
        tag = meta["tag_name"]
        latest = tag[1:-3] if re.fullmatch(r"v\d+\.\d+\.\d+-ga", tag) else tag[1:]
        current_core, _, preview = current.partition("-")
        # 1.0.0 to 4.0.1 were historical numbering. Never suggest downgrading to one of them.
        new, installed = version(latest), version(current_core)
        historical = not tag.endswith("-ga") and (1, 0, 0) <= new <= (4, 0, 1) and int(meta.get("id", 0)) <= 506159216
        newer = not historical and (new > installed or (bool(preview) and new == installed))
        result = {"version": latest, "newer": newer}
        if not newer and action == "check":
            return result
        name = f"Probe-{latest}-windows-x64.zip"
        url = f"https://github.com/{REPO}/releases/download/{tag}/{name}"
        asset = next((x for x in meta["assets"] if x.get("name") == name), {})
        digest = asset.get("digest") or ""
        size = asset.get("size", 0)
        if (asset.get("browser_download_url") != url or not re.fullmatch("sha256:[0-9a-f]{64}", digest)
                or type(size) is not int or not 0 < size <= MAX_SIZE):
            raise ValueError("版本缺少可核验的 Windows 安装包。")
        result.update(size=size, digest=digest)
        if action == "download":
            if not newer or latest != payload.get("version") or digest != payload.get("digest"):
                raise ValueError("发布版本已变化，请重新检查。")
            destination = Path.home() / "Downloads" / name
            if destination.exists():
                raise ValueError("下载目录已有同名文件，请先检查。")
            content = fetch(url, size)
            if len(content) != size or "sha256:" + hashlib.sha256(content).hexdigest() != digest:
                raise ValueError("下载校验失败，未保存文件。")
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open("xb") as archive:
                archive.write(content)
            result["path"] = str(destination)
        return result
    except (AttributeError, KeyError, TypeError, json.JSONDecodeError):
        raise ValueError("无法解析 GitHub 发布信息。") from None
    except OSError:
        raise ValueError("写入失败，请检查下载目录和磁盘空间。") from None
    finally:
        LOCK.release()
