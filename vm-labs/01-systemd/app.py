#!/usr/bin/env python3
"""Minimal HTTP service for the isolated NetOps Linux VM exercise."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import sys

BODY = b'{"status":"ok","service":"netops-vm01"}\n'


def parse_port(path):
    lines = Path(path).read_text(encoding="utf-8").splitlines()
    values = []
    for number, line in enumerate(lines, 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if not line.startswith("listen_port="):
            raise ValueError(f"{path}:{number}: unknown setting; expected listen_port")
        value = line.split("=", 1)[1].strip()
        if not re.fullmatch(r"[0-9]{1,5}", value) or not 1024 <= int(value) <= 65535:
            raise ValueError(f"{path}:{number}: listen_port must be an integer from 1024 to 65535 (got {value!r})")
        values.append(int(value))
    if len(values) != 1:
        raise ValueError(f"{path}: expected exactly one listen_port setting")
    return values[0]


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/health":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(BODY)))
        self.end_headers()
        self.wfile.write(BODY)


def main():
    if len(sys.argv) != 3:
        print("usage: app.py CONFIG BIND_IPV4", file=sys.stderr)
        return 2
    path, bind = sys.argv[1:]
    try:
        port = parse_port(path)
    except (OSError, ValueError) as error:
        print(f"NETOPS_VM01 CONFIG ERROR: {error}", file=sys.stderr, flush=True)
        return 78
    try:
        with ThreadingHTTPServer((bind, port), Handler) as server:
            print(f"NETOPS_VM01 listening on {bind}:{port}", flush=True)
            server.serve_forever()
    except OSError as error:
        print(f"NETOPS_VM01 SOCKET ERROR: {error}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
