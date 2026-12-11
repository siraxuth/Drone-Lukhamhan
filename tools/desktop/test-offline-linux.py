"""Run the packaged server with loopback only and a read-only installation."""
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[2]
if "--inside" not in sys.argv:
    os.execvp("unshare", ["unshare", "--user", "--map-root-user", "--net", "--mount", sys.executable, str(Path(__file__).resolve()), "--inside"])

os.chdir(root)
subprocess.run(["ip", "link", "set", "lo", "up"], check=True)
for path in [root / ".desktop-resources", root / ".next/standalone"]:
    if not path.is_dir():
        raise SystemExit("Build desktop resources before the offline test")
    subprocess.run(["mount", "--bind", str(path), str(path)], check=True)
    subprocess.run(["mount", "-o", "remount,bind,ro", str(path)], check=True)
os.execvp("node", ["node", "tools/language/tests/desktop.mjs"])
