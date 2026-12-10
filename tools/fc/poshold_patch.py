"""Patch the verified RCSA pilot 123 low-alt build; never writes to a device.

Rebase horizontal targets with the pilot's own getter/setters when lifting off
and when receiving a Nano height-only command. A height command must not reuse
the previous flight's XY targets. Existing XYZ mission paths are left intact.
"""
import argparse
import hashlib
import struct
from pathlib import Path

SOURCE_SHA256 = 'f14d706b12db3bc49e42bde552cbb2c37ec47d71f3569148c9751e5ae5acef7b'
BASE = 0x10000
HEIGHT_HOOK = 0x42330
TAKEOFF_HOOK = HEIGHT_HOOK + 20
RX_HEADER = 148
MARKER = b'RCSA_POSFIX_V3: native XY rebase\0'


def branch(source, target, link=False):
    displacement = target - source - 8
    if displacement % 4 or not -(1 << 25) <= displacement < (1 << 25):
        raise ValueError('ARM branch is unaligned or out of range')
    return (0xEB000000 if link else 0xEA000000) | ((displacement // 4) & 0xFFFFFF)


def patch_pilot(source):
    if hashlib.sha256(source).hexdigest() != SOURCE_SHA256:
        raise ValueError('Refusing: pilot is not the verified RCSA 123 low-alt binary')
    rx = struct.unpack_from('<8I', source, RX_HEADER)
    if rx != (1, 0, BASE, BASE, 0x3232C, 0x3232C, 5, 0x10000):
        raise ValueError('Refusing: unexpected ELF RX segment')
    if any(source[0x3232C:0x32F34]):
        raise ValueError('Refusing: ELF padding is occupied')

    words = [
        # Save altitude argument and return address, rebase XYZ frames' XY
        # through control_set_pos_ned_target_curr, and reset brake state.
        0xE92D4001,                         # push {r0, lr}, aligned 8-byte stack
        branch(HEIGHT_HOOK + 4, 0x15FAC, True),
        branch(HEIGHT_HOOK + 8, 0x1A664, True),
        0xE8BD4001,                         # pop {r0, lr}
        branch(HEIGHT_HOOK + 16, 0x18DF8),   # original altitude setter, tail call
        # The takeoff call runs once after motor pre-spin and yaw setup.
        0xE92D4010,                         # push {r4, lr}
        branch(TAKEOFF_HOOK + 4, 0x2AD8C, True),  # original yaw target setter
        branch(TAKEOFF_HOOK + 8, 0x15FAC, True),
        branch(TAKEOFF_HOOK + 12, 0x1A664, True),
        0xE8BD8010,                         # pop {r4, pc}
    ]
    output = bytearray(source)
    for site, original, destination in (
        (0x2D5B0, 0x18DF8, HEIGHT_HOOK),
        (0x1B87C, 0x2AD8C, TAKEOFF_HOOK),
    ):
        if struct.unpack_from('<I', source, site - BASE)[0] != branch(site, original, True):
            raise ValueError(f'Refusing: unexpected call at {site:#x}')
        struct.pack_into('<I', output, site - BASE, branch(site, destination, True))
    payload = struct.pack('<10I', *words) + MARKER
    start = HEIGHT_HOOK - BASE
    output[start:start + len(payload)] = payload
    # Make the formerly unused padding part of the RX load segment. Keep every
    # file offset, virtual address, other segment and existing section unchanged.
    struct.pack_into('<2I', output, RX_HEADER + 16, start + len(payload), start + len(payload))
    return bytes(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error('Keep the verified input binary unchanged')
    data = patch_pilot(args.source.read_bytes())
    args.output.write_bytes(data)
    print(f'pilot SHA256: {hashlib.sha256(data).hexdigest()}')
    print(f'pilot MD5: {hashlib.md5(data).hexdigest()}')


if __name__ == '__main__':
    main()
