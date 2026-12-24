#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
GIS Lab · 本地导出服务
========================================

作用：把页面里算出来的成品（zip / geojson / csv / png）**直接写进用户选的文件夹**，
      顺带提供页面内的目录浏览。**不做任何 GIS 计算**——几何校正的数学、重采样、
      编解码全在浏览器里跑完了，这里只负责落盘。

为什么需要它（而不是直接 <a download>）：
  1. 预览面板的 iframe 多半没开 allow-downloads，a.click() 会被静默拦截
  2. 就算能下，Chrome 只肯往「下载」目录放、还弹保存框，用户没法决定放哪儿
  字节 POST 到本机服务就同时绕开这两条。

接口（全 GET/POST，简单请求，绕过 CORS 预检）：
  GET  /ping                  → {"ok":true,...}
  GET  /list?path=..&dirsOnly=1 → 目录内容，给页面里的目录浏览器用
  GET  /drives                → 可用盘符
  POST /save?dir=..&name=..   → 写文件（body 是文件字节）
  GET  /reveal?path=..        → 在资源管理器里定位文件
  GET  /                    → 返回页面（服务与页面同生共死）

安全：
  - 只监听 127.0.0.1
  - 拒绝写到盘符根 / 系统目录
  - 绝不覆盖已有文件（自动改名 _2 / _3）
  - 先写 .part 再原子替换，中断不会留半个文件

常驻策略：
  **不要空闲自杀**。必须以后台长任务方式启动，脚本一直挂前台，
  生命周期归工具层托管。脱离任务管理的进程会在会话结束时被清理，
  页面随即全部 Failed to fetch。

用法：
    python scripts/export_service.py              # 自动选端口
    python scripts/export_service.py --port 19920
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PAGE = os.path.join(ROOT, "assets", "index.html")

MAX_BYTES = 512 * 1024 * 1024          # 单次保存上限 512MB
_SYS_DIRS = (
    "C:\\Windows", "C:\\Program Files", "C:\\Program Files (x86)",
    "C:\\ProgramData", "/usr", "/etc", "/bin", "/sbin", "/System", "/Library",
)


# ---------------------------------------------------------------- 路径工具
def safe_path(raw: str) -> str:
    if not raw:
        raise ValueError("路径为空")
    return os.path.abspath(os.path.normpath(os.path.expanduser(str(raw))))


def blocked_outdir(p: str) -> bool:
    """禁止写到盘符根或系统目录（误点一下就散在 C:\\ 里，很难找）。"""
    ap = os.path.abspath(p)
    if os.name == "nt":
        if re.match(r"^[A-Za-z]:[\\/]?$", ap):
            return True
    elif ap == "/":
        return True
    low = ap.lower().replace("/", "\\")
    for s in _SYS_DIRS:
        if low == s.lower().replace("/", "\\") or low.startswith(s.lower().replace("/", "\\") + "\\"):
            return True
    return False


def fmt_size(n: int) -> str:
    if n < 1024:
        return "%d B" % n
    if n < 1048576:
        return "%.0f KB" % (n / 1024)
    if n < 1073741824:
        return "%.1f MB" % (n / 1048576)
    return "%.2f GB" % (n / 1073741824)


def list_drives() -> list:
    out = []
    if os.name == "nt":
        import string
        for ch in string.ascii_uppercase:
            d = ch + ":\\"
            if os.path.exists(d):
                out.append(d)
    else:
        out = ["/"]
    return out


def list_dir(path: str, dirs_only: bool) -> dict:
    path = safe_path(path)
    if not os.path.isdir(path):
        raise ValueError("目录不存在：%s" % path)
    items = []
    try:
        with os.scandir(path) as it:
            for e in it:
                try:
                    if e.name.startswith("."):
                        continue
                    is_dir = e.is_dir()
                    if dirs_only and not is_dir:
                        continue
                    st = e.stat()
                    items.append({
                        "name": e.name,
                        "dir": is_dir,
                        "size": 0 if is_dir else st.st_size,
                        "sizeText": "" if is_dir else fmt_size(st.st_size),
                        "mtime": int(st.st_mtime),
                    })
                except OSError:
                    continue
    except PermissionError:
        raise ValueError("没有权限读取：%s" % path)
    items.sort(key=lambda x: (not x["dir"], x["name"].lower()))
    parent = os.path.dirname(path.rstrip("\\/")) or path
    return {
        "ok": True, "path": path, "parent": parent if parent != path else None,
        "items": items, "writable": os.access(path, os.W_OK) and not blocked_outdir(path),
        "blocked": blocked_outdir(path),
    }


def crumbs(path: str) -> list:
    path = os.path.abspath(path)
    parts, out = [], []
    while True:
        head, tail = os.path.split(path)
        if tail:
            parts.append(tail)
            path = head
        else:
            if head:
                out.append({"name": head, "path": head})
            break
    for p in reversed(parts):
        out.append({"name": p, "path": os.path.join(out[-1]["path"], p) if out else p})
    return out


# ---------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = "GISLabExport/1.0"
    proto_version = "HTTP/1.1"

    def log_message(self, fmt, *args):        # 静音，避免刷屏
        pass

    # ---- 响应工具 ----
    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(self, data: bytes, ctype: str, code=200):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Content-Length", "0")
        self.end_headers()

    # ---- GET ----
    def do_GET(self):
        try:
            u = urlparse(self.path)
            route = u.path
            q = {k: v[0] for k, v in parse_qs(u.query, keep_blank_values=True).items()}

            if route in ("/", "/index.html"):
                if not os.path.isfile(PAGE):
                    return self._send_json({"ok": False, "error": "找不到页面 %s" % PAGE}, 404)
                with open(PAGE, "rb") as f:
                    return self._send_bytes(f.read(), "text/html; charset=utf-8")

            # 页面用相对路径引用 landsat/vendor/*.js、rs-pixel/、rs-cube/，
            # 必须一并托管，否则 http 打开时会 404
            if (route.startswith("/landsat/") or route.startswith("/assets/")
                    or route.startswith("/rs-pixel/") or route.startswith("/rs-cube/")
                    or route.startswith("/rs-contour/")
                    or route.startswith("/rs-edit/")):
                return self._static(route)

            if route == "/ping":
                return self._send_json({
                    "ok": True, "service": "gislab-export", "version": "1.0",
                    "port": self.server.server_address[1],
                })

            if route == "/drives":
                return self._send_json({"ok": True, "drives": list_drives()})

            if route == "/list":
                path = unquote(q.get("path", "")).strip() or os.path.expanduser("~")
                dirs_only = q.get("dirsOnly", "0") in ("1", "true", "yes")
                res = list_dir(path, dirs_only)
                res["crumbs"] = crumbs(res["path"])
                return self._send_json(res)

            if route == "/reveal":
                path = unquote(q.get("path", ""))
                if not path or not os.path.exists(path):
                    return self._send_json({"ok": False, "error": "文件不存在"}, 404)
                try:
                    if os.name == "nt":
                        subprocess.Popen(["explorer", "/select,", os.path.normpath(path)])
                    elif sys.platform == "darwin":
                        subprocess.Popen(["open", "-R", path])
                    else:
                        subprocess.Popen(["xdg-open", os.path.dirname(path)])
                    return self._send_json({"ok": True})
                except Exception as e:                          # noqa: BLE001
                    return self._send_json({"ok": False, "error": str(e)}, 500)

            return self._send_json({"ok": False, "error": "未知接口: " + route}, 404)
        except ValueError as e:
            return self._send_json({"ok": False, "error": str(e)}, 400)
        except Exception as e:                                  # noqa: BLE001
            return self._send_json({"ok": False, "error": str(e)[:300]}, 500)

    # ---- POST ----
    def _static(self, route):
        """托管页面依赖的本地静态资源（脚本 / 数据 / 样式）。"""
        rel = route.lstrip("/")
        # 去掉可能重复的 assets/ 前缀
        if rel.startswith("assets/"):
            rel = rel[len("assets/"):]
        target = os.path.abspath(os.path.join(ROOT, "assets", rel))
        assets_root = os.path.abspath(os.path.join(ROOT, "assets"))
        # 防目录穿越
        if not target.startswith(assets_root + os.sep):
            return self._send_json({"ok": False, "error": "路径非法"}, 403)
        if not os.path.isfile(target):
            return self._send_json({"ok": False, "error": "资源不存在: " + route}, 404)
        ext = os.path.splitext(target)[1].lower()
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".htm": "text/html; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".mjs": "text/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
            ".webp": "image/webp", ".gif": "image/gif",
            ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8",
            ".bin": "application/octet-stream",
            ".wasm": "application/wasm",
            ".woff2": "font/woff2",
        }.get(ext, "application/octet-stream")
        with open(target, "rb") as f:
            self._send_bytes(f.read(), ctype)

    def do_POST(self):
        try:
            u = urlparse(self.path)
            if u.path == "/save":
                return self._save(u)
            return self._send_json({"ok": False, "error": "未知接口"}, 404)
        except ValueError as e:
            return self._send_json({"ok": False, "error": str(e)}, 400)
        except Exception as e:                                  # noqa: BLE001
            return self._send_json({"ok": False, "error": str(e)[:300]}, 500)

    def _save(self, u):
        q = {k: v[0] for k, v in parse_qs(u.query, keep_blank_values=True).items()}
        outdir = unquote(q.get("dir", "")).strip()
        raw_name = unquote(q.get("name", "")).strip() or "output.bin"

        name = os.path.basename(raw_name.replace("\\", "/"))
        if not re.match(r'^[^\\/:*?"<>|]{1,120}$', name):
            return self._send_json({"ok": False, "error": "文件名不合法"}, 400)
        if not outdir:
            return self._send_json({"ok": False, "error": "没有指定输出目录"}, 400)

        outdir = safe_path(outdir)
        if not os.path.isdir(outdir):
            return self._send_json({"ok": False, "error": "输出目录不存在：%s" % outdir}, 400)
        if blocked_outdir(outdir):
            return self._send_json({"ok": False, "error": "不能写到盘符根或系统目录，请选一个子文件夹"}, 400)
        if not os.access(outdir, os.W_OK):
            return self._send_json({"ok": False, "error": "这个目录没有写入权限"}, 403)

        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return self._send_json({"ok": False, "error": "请求体为空"}, 400)
        if length > MAX_BYTES:
            return self._send_json({"ok": False, "error": "结果超过 512MB，请减小输出尺寸"}, 413)

        data = self.rfile.read(length)
        dst = os.path.join(outdir, name)
        k = 2
        while os.path.exists(dst):
            root, ext = os.path.splitext(dst)
            dst = "%s_%d%s" % (root, k, ext)
            k += 1

        tmp = dst + ".part"
        try:
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, dst)
        except Exception:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass
            raise

        return self._send_json({
            "ok": True, "path": dst, "name": os.path.basename(dst),
            "bytes": len(data), "sizeText": fmt_size(len(data)),
        })


def find_free_port(preferred: int = 0) -> int:
    import socket
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind(("127.0.0.1", preferred))
        return s.getsockname()[1]
    finally:
        s.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=0, help="0 = 自动选空闲端口")
    args = ap.parse_args()

    port = args.port or find_free_port(0)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    httpd.daemon_threads = True

    print(json.dumps({"ok": True, "ready": True, "port": port,
                      "url": "http://127.0.0.1:%d/" % port}, ensure_ascii=False), flush=True)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
