"""Exercise the real Python service and external HTTP client, without host setup."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import select
import socket
import subprocess
import sys
import tempfile
import threading
import unittest

ROOT = Path(__file__).resolve().parents[1]
STAND = ROOT / "stand" if (ROOT / "stand").is_dir() else ROOT


class Stand(unittest.TestCase):
    def test_broken_edit_restore(self):
        with tempfile.TemporaryDirectory() as t:
            config = Path(t) / "app.conf"
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            bad = "# fixture\nlisten_port=unset\n"
            config.write_text(bad)
            program = [sys.executable, str(STAND / "app.py"), str(config), "127.0.0.1"]
            probe = ["bash", str(STAND / "check-client.sh"), f"http://127.0.0.1:{port}/health"]
            no_proxy = {**os.environ, "http_proxy": "http://127.0.0.1:1"}
            rejected = subprocess.run(program, capture_output=True, text=True, timeout=5)
            self.assertEqual(rejected.returncode, 78)
            self.assertIn(f"{config}:2:", rejected.stderr)
            self.assertEqual(subprocess.run(probe, capture_output=True, env=no_proxy, timeout=7).returncode, 1)
            backup = config.with_suffix(".conf.bak")
            backup.write_text(config.read_text())
            config.write_text(f"# fixture\nlisten_port={port}\n")
            with subprocess.Popen(program, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as app:
                try:
                    self.assertTrue(select.select([app.stdout], [], [], 5)[0], "service did not start")
                    self.assertIn("listening on", app.stdout.readline())
                    passed = subprocess.run(probe, capture_output=True, text=True, env=no_proxy, timeout=7)
                    self.assertEqual(passed.returncode, 0, passed.stderr)
                    self.assertIn("HTTP 200", passed.stdout)
                    self.assertIn('{"status":"ok","service":"netops-vm01"}', passed.stdout)
                    wrong_path = subprocess.run(["curl", "--noproxy", "*", "-sS", "-o", "/dev/null", "-w", "%{http_code}", f"http://127.0.0.1:{port}/wrong"], capture_output=True, text=True, timeout=7)
                    self.assertEqual(wrong_path.stdout, "404")
                finally:
                    app.terminate()
            config.write_text(backup.read_text())
            self.assertEqual(subprocess.run(program, capture_output=True, timeout=5).returncode, 78)
            self.assertEqual(subprocess.run(probe, capture_output=True, env=no_proxy, timeout=7).returncode, 1)

    def test_unrelated_200_rejected(self):
        class OtherService(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"status":"ok","service":"other"}')

        with ThreadingHTTPServer(("127.0.0.1", 0), OtherService) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                target = f"http://127.0.0.1:{server.server_port}/health"
                check = subprocess.run(["bash", str(STAND / "check-client.sh"), target], capture_output=True, text=True, timeout=7)
                self.assertEqual(check.returncode, 1)
                self.assertIn("HTTP 200", check.stderr)
            finally:
                server.shutdown()
                thread.join(5)

    def test_fail_closed(self):
        args = ["bash", str(STAND / "prepare-vm.sh")]
        rejected = subprocess.run(args, capture_output=True, text=True, timeout=5)
        self.assertEqual(rejected.returncode, 1)
        self.assertIn("--isolated-vm", rejected.stderr)
        self.assertEqual(subprocess.run(["bash", str(STAND / "check-client.sh"), "file:///etc/passwd"], capture_output=True, timeout=5).returncode, 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
