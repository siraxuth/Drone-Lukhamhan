"""Run the server or final AppImage with loopback only and a read-only installation."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

parser = argparse.ArgumentParser()
parser.add_argument('--inside', action='store_true')
parser.add_argument('--appimage', type=Path)
args = parser.parse_args()
if not args.inside:
    os.execvp('unshare', ['unshare', '--user', '--map-root-user', '--net', '--mount', sys.executable, str(Path(__file__).resolve()), '--inside', *sys.argv[1:]])

root = Path(__file__).resolve().parents[2]
image = args.appimage.resolve() if args.appimage else None
os.chdir(root)
subprocess.run(['ip', 'link', 'set', 'lo', 'up'], check=True)
temporary = tempfile.TemporaryDirectory(prefix='studio-appimage-') if image else None
mounts = []
env = os.environ.copy()
node = 'node'
try:
    if image:
        offset = int(subprocess.check_output([str(image), '--appimage-offset'], text=True))
        extracted = Path(temporary.name) / 'squashfs-root'
        subprocess.run([
            'unsquashfs', '-strict-errors', '-no-xattrs', '-offset', str(offset),
            '-d', str(extracted), str(image),
        ], check=True)
        plugins = extracted / 'usr/lib/gstreamer-1.0'
        for name in ('libgstapp.so', 'libgstaudioconvert.so', 'libgstaudioresample.so', 'libgstpulseaudio.so'):
            if not (plugins / name).is_file():
                raise SystemExit(f'AppImage audio plugin missing: {name}')
        installed = extracted / 'usr/lib/Lukhamhan Drone Studio'
        node = str(installed / 'node/node')
        env.update(DRONE_TEST_NODE=node, DRONE_TEST_WEBAPP=str(installed / 'webapp'), DRONE_TEST_RESOURCES=str(installed / 'drone-studio-resources'))
        paths = [installed]
    else:
        paths = [root / '.desktop-resources', root / '.next/standalone']
    for path in paths:
        if not path.is_dir():
            raise SystemExit(f'Installation missing: {path}')
        subprocess.run(['mount', '--bind', str(path), str(path)], check=True)
        mounts.append(path)
        subprocess.run(['mount', '-o', 'remount,bind,ro', str(path)], check=True)
    result = subprocess.run([node, 'tools/language/tests/desktop.mjs'], env=env)
finally:
    for path in reversed(mounts):
        # clangd may still be reaping after the test server's process group exits.
        for attempt in range(50):
            unmount = subprocess.run(['umount', str(path)], capture_output=True)
            if unmount.returncode == 0:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError(unmount.stderr.decode())
    if temporary:
        temporary.cleanup()
sys.exit(result.returncode)
