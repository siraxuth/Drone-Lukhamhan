"""Rebuild the verified FC image with only pilot replaced; no device access.

Use squashfs-tools' pseudo archive to preserve device nodes, ownership,
permissions, timestamps, hard links and every original file.
"""
import argparse
import hashlib
import shlex
import struct
import subprocess
import tempfile
from pathlib import Path

from poshold_patch import patch_pilot

SOURCE_IMAGE_SHA256 = '213d71e2088b18d496335398522e13a5947b80a2a618b44528dde2a4fe8ee69f'
ROOT_SIZE = 0x25C000
DATA_MARKER = b'\n#\n# START OF DATA - DO NOT MODIFY\n#\n'


def archive_contents(data):
    metadata, contents = data.split(DATA_MARKER, 1)
    files, nodes = {}, []
    for line in metadata.splitlines():
        fields = line.decode().split()
        if len(fields) > 1 and fields[1] == 'R':
            size, offset = int(fields[6]), int(fields[7])
            files[fields[0]] = (fields[2:7] + fields[8:],
                                hashlib.sha256(contents[offset:offset + size]).hexdigest())
        else:
            nodes.append(line)
    return files, nodes


def build(source, output, squashfs_tools):
    original = source.read_bytes()
    if len(original) != ROOT_SIZE or hashlib.sha256(original).hexdigest() != SOURCE_IMAGE_SHA256:
        raise ValueError('Refusing: source is not the verified FC rootfs backup')
    if output.resolve() == source.resolve():
        raise ValueError('Keep the original backup unchanged')
    unpack = squashfs_tools / 'unsquashfs'
    pack = squashfs_tools / 'mksquashfs'
    with tempfile.TemporaryDirectory(prefix='rcsa-poshold-') as directory:
        work = Path(directory)
        archive = work / 'root.pseudo'
        subprocess.run([unpack, '-no-progress', '-pf', archive, source], check=True)
        pilot = subprocess.run([unpack, '-cat', source, 'img_app/pilot/pilot'],
                               check=True, capture_output=True).stdout
        patched = work / 'pilot'
        patched.write_bytes(patch_pilot(pilot))
        pseudo = archive.read_bytes()
        root = pseudo.splitlines()[0].decode().split()
        if root[:2] != ['/', 'D']:
            raise ValueError('Unexpected root directory metadata')
        prefix = b'img_app/pilot/pilot R '
        start = pseudo.index(prefix)
        end = pseudo.index(b'\n', start)
        fields = pseudo[start:end].decode().split()
        # F retains the original inode timestamp, mode, uid and gid.
        replacement = f'{fields[0]} F {" ".join(fields[2:6])} cat {shlex.quote(str(patched))}'
        archive.write_bytes(pseudo[:start] + replacement.encode() + pseudo[end:])
        empty = work / 'empty'
        empty.mkdir()
        image = work / 'root.squashfs'
        subprocess.run([pack, empty, image, '-pf', archive, '-noappend', '-comp', 'xz',
                        '-b', '131072', '-no-xattrs', '-processors', '2', '-no-progress',
                        '-root-time', root[2], '-root-mode', root[3],
                        '-root-uid', root[4], '-root-gid', root[5],
                        '-mkfs-time', str(struct.unpack_from('<I', original, 8)[0]),
                        '-quiet'], check=True)
        data = image.read_bytes()
        if len(data) > ROOT_SIZE:
            raise ValueError('Rebuilt rootfs does not fit mtd2')
        data += b'\xff' * (ROOT_SIZE - len(data))
        output.write_bytes(data)
        back = subprocess.run([unpack, '-cat', output, 'img_app/pilot/pilot'],
                              check=True, capture_output=True).stdout
        if back != patched.read_bytes():
            raise ValueError('Rebuilt pilot does not match patch')
        after = work / 'after.pseudo'
        subprocess.run([unpack, '-no-progress', '-pf', after, output], check=True)
        old_files, old_nodes = archive_contents(pseudo)
        new_files, new_nodes = archive_contents(after.read_bytes())
        changed = [path for path in old_files if old_files[path] != new_files.get(path)]
        if (old_files.keys() != new_files.keys() or old_nodes != new_nodes or
                changed != ['img_app/pilot/pilot'] or
                old_files[changed[0]][0] != new_files[changed[0]][0]):
            raise ValueError(f'Rebuilt image changed unexpected files or inode metadata: {changed}')
        print(f'Verified {len(old_files)} regular files: only pilot bytes changed; all inode metadata preserved')
        print(f'rootfs SHA256: {hashlib.sha256(data).hexdigest()}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--squashfs-tools', type=Path, required=True)
    args = parser.parse_args()
    build(args.source, args.output, args.squashfs_tools)
