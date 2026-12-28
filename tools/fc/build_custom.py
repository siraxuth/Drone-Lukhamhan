"""Offline, reproducible FC variant builder. Inputs and raw images remain private.
Usage: python build_custom.py STABLE_ROOTFS OUTPUT_DIRECTORY --squashfs-tools DIR
"""
import argparse
import hashlib
import shlex
import struct
import subprocess
import tempfile
from pathlib import Path

from build_poshold_image import archive_contents, ROOT_SIZE
from poshold_patch import BASE, HEIGHT_HOOK, TAKEOFF_HOOK, branch

STABLE = '92220819146463db80e8b3e01162e50aafd5b3b72bd1184f79885bda25c745e5'
PILOT = 'img_app/pilot/pilot'
AUTORUN = 'etc/autorun.sh'
HELPER = 'img_app/bin/posreset'
HERE = Path(__file__).resolve().parent


def variant(stable, mask):
    """Restore individual original call sites, keeping all other instructions unchanged."""
    if hashlib.md5(stable).hexdigest() != '42f574574826f2c124bf767ad163216f':
        raise ValueError('Expected Studio Stable pilot')
    image = bytearray(stable)
    for bit, address, expected, original in [
        (1, 0x18e04, 0xeef50a00, 0xeef60a00),
        (1, 0x1d588, 0x3e800000, 0x3ecccccd),
        (2, 0x1b87c, branch(0x1b87c, TAKEOFF_HOOK, True), branch(0x1b87c, 0x2ad8c, True)),
        (4, 0x2d5b0, branch(0x2d5b0, HEIGHT_HOOK, True), branch(0x2d5b0, 0x18df8, True)),
    ]:
        if struct.unpack_from('<I', image, address - BASE)[0] != expected:
            raise ValueError('Unexpected original instruction')
        if not mask & bit:
            struct.pack_into('<I', image, address - BASE, original)
    return bytes(image)


def customize(script):
    # No shell sourcing. The helper validates all three inputs independently.
    start = script.index(b'# Clear stale')
    script = script[:start] + b'''flags=31
stable=2500
timeout=30000
if [ -s /netPrivate/studio-v1 ]; then
    read -r flags stable timeout < /netPrivate/studio-v1
fi
case "$flags" in
    ''|*[!0-9]*|???*) flags=31 ;;
esac
''' + script[start:]
    script = script.replace(b'posreset "$pilot_pid"', b'posreset "$pilot_pid" "$flags" "$stable" "$timeout"')
    script = script.replace(b'while [ ! -f /netPrivate/disable-tilt-buzzer ]; do', b'while [ "$((flags & 4))" -ne 0 ]; do')
    if b'"$flags" "$stable"' not in script or b'flags & 4' not in script:
        raise ValueError('Unsupported startup script')
    subprocess.run(['sh', '-n'], input=script, check=True)
    return script


def build(source, output, tools):
    data = source.read_bytes()
    if len(data) != ROOT_SIZE or hashlib.sha256(data).hexdigest() != STABLE:
        raise ValueError('Requires unmodified Stable image')
    output.mkdir(parents=True, exist_ok=True)
    unpack, pack = tools / 'unsquashfs', tools / 'mksquashfs'
    with tempfile.TemporaryDirectory() as path:
        work = Path(path)
        def archive(image):
            pseudo = work / 'tree'
            pseudo.unlink(missing_ok=True)
            subprocess.run([unpack, '-no-progress', '-pf', pseudo, image], check=True, stdout=subprocess.DEVNULL)
            return pseudo.read_bytes()
        def read(image, name):
            return subprocess.check_output([unpack, '-cat', image, name])
        orig = archive(source)
        old_files, nodes = archive_contents(orig)
        root = orig.splitlines()[0].decode().split()
        helper = output / 'fc-check'
        subprocess.run(['clang','--target=arm-linux-musleabi','-marm','-Os','-Wall','-Wextra','-Werror',
                        '-ffreestanding','-fno-stack-protector','-nostdlib','-static','-fuse-ld=lld',
                        HERE/'posreset.c','-o',helper], check=True)
        pilot = read(source, PILOT)
        startup = customize(read(source, AUTORUN))
        empty = work/'empty'
        empty.mkdir()
        for mask in range(8):
            pseudo = orig
            files = {PILOT: variant(pilot, mask), AUTORUN: startup, HELPER: helper.read_bytes()}
            for name, contents in files.items():
                start = pseudo.index((name + ' R ').encode())
                end = pseudo.index(b'\n', start)
                items = pseudo[start:end].decode().split()
                tmp = work / Path(name).name
                tmp.write_bytes(contents)
                line = f'{name} F {" ".join(items[2:6])} cat {shlex.quote(str(tmp))}'
                pseudo = pseudo[:start] + line.encode() + pseudo[end:]
            (work/'new').write_bytes(pseudo)
            image = output / f'{mask}.bin'
            subprocess.run([pack, empty, image, '-pf', work/'new', '-noappend', '-comp', 'xz', '-b',
                            '131072','-no-xattrs','-processors','2','-no-progress','-root-time',root[2],
                            '-root-mode',root[3],'-root-uid',root[4],'-root-gid',root[5],
                            '-mkfs-time',str(struct.unpack_from('<I',data,8)[0]),'-quiet'], check=True)
            buf = image.read_bytes()
            if len(buf) > ROOT_SIZE:
                raise ValueError('FC image too large')
            image.write_bytes(buf.ljust(ROOT_SIZE,b'\xff'))
            after, new_nodes = archive_contents(archive(image))
            if nodes != new_nodes or old_files.keys() != after.keys():
                raise ValueError('Unexpected metadata changes')
            for name, (attrs, digest) in old_files.items():
                if name in files:
                    attrs = [*attrs[:4], str(len(files[name])), *attrs[5:]]
                want = hashlib.sha256(files[name]).hexdigest() if name in files else digest
                if after[name] != (attrs, want):
                    raise ValueError(f'Unexpected changes: {name}')
            print(mask, len(buf), hashlib.sha256(image.read_bytes()).hexdigest())


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('source', type=Path)
    cli.add_argument('output', type=Path)
    cli.add_argument('--squashfs-tools', type=Path, required=True)
    args = cli.parse_args()
    build(args.source, args.output, args.squashfs_tools)
