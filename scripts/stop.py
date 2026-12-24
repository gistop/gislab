#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Stop the GIS Lab local server.

Usage:
    python scripts/stop.py            # stop the server on default port 19920
    python scripts/stop.py --port 9000
"""
import argparse
import re
import subprocess
import sys


def listener_pid(port: int):
    """Find the PID listening on 127.0.0.1:<port> via netstat (Windows)."""
    try:
        out = subprocess.run(
            ["netstat", "-ano"], capture_output=True, text=True, timeout=10
        ).stdout
    except Exception:
        return None
    pat = re.compile(rf"127\.0\.0\.1:{port}\s+\S+\s+LISTENING\s+(\d+)")
    for line in out.splitlines():
        m = pat.search(line.strip())
        if m:
            return int(m.group(1))
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description="Stop GIS Lab local server")
    ap.add_argument("--port", type=int, default=19920)
    args = ap.parse_args()

    pid = listener_pid(args.port)
    if not pid:
        print(f"[ok] no server listening on 127.0.0.1:{args.port}")
        return 0

    try:
        subprocess.run(["taskkill", "/PID", str(pid), "/F"], check=True,
                       capture_output=True, text=True, timeout=10)
        print(f"[ok] stopped PID {pid} (port {args.port})")
        return 0
    except Exception as e:
        print(f"[error] failed to stop PID {pid}: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
