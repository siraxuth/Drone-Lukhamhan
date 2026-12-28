"""Run the real ARM height handler against stale targets, without hardware.

Usage: python test_poshold_patch.py /private/path/to/verified/pilot
Requires the optional unicorn Python package; vendor binaries stay outside git.
"""
import struct
import sys
import unittest
from pathlib import Path

from unicorn import Uc, UC_ARCH_ARM, UC_MODE_ARM
from unicorn.arm_const import (
    UC_ARM_REG_R0, UC_ARM_REG_R4, UC_ARM_REG_SP, UC_ARM_REG_LR, UC_ARM_REG_PC,
    UC_ARM_REG_C1_C0_2, UC_ARM_REG_FPEXC,
)

SOURCE = Path(sys.argv.pop(1)).read_bytes()


def machine(binary):
    cpu = Uc(UC_ARCH_ARM, UC_MODE_ARM)
    cpu.mem_map(0x10000, 0x400000)
    for offset in (148, 180):
        _, file_offset, address, _, size, *_ = struct.unpack_from('<8I', binary, offset)
        cpu.mem_write(address, binary[file_offset:file_offset + size])
    cpu.mem_map(0x700000, 0x10000)
    cpu.reg_write(UC_ARM_REG_SP, 0x70F000)
    cpu.reg_write(UC_ARM_REG_C1_C0_2, 0xF00000)
    cpu.reg_write(UC_ARM_REG_FPEXC, 0x40000000)
    cpu.mem_write(0x3E8908, struct.pack('<8f', 1, 2, .6, 3, 4, .6, 5, 6))
    # The third flight had a stale Y target near -.10 and estimated Y near 1.27.
    for address in (0x78F94, 0x78F78, 0x78FA0):
        cpu.mem_write(address, struct.pack('<3f', -.335, -.1, .6))
    cpu.mem_write(0x536D0, b'\x01' * 40)
    return cpu


def xy(cpu):
    return [struct.unpack('<2f', cpu.mem_read(address, 8))
            for address in (0x78F94, 0x78F78, 0x78FA0)]


def height(cpu, centimetres):
    cpu.mem_write(0x700100, bytes((centimetres, 0, 0, 0)))
    cpu.reg_write(UC_ARM_REG_R0, 0x700100)
    cpu.emu_start(0x2D574, 0x2D5B4, count=10000)
    assert cpu.reg_read(UC_ARM_REG_PC) == 0x2D5B4, 'Height handler did not finish'
    return bytes(cpu.mem_read(0x53654, 16))


class PosholdPatchTests(unittest.TestCase):
    def patched(self):
        from poshold_patch import patch_pilot
        return patch_pilot(SOURCE)

    def test_all_custom_pilot_combinations(self):
        from build_custom import variant
        for mask in range(8):
            with self.subTest(mask=mask):
                image = variant(self.patched(), mask)
                cpu = machine(image)
                before = xy(cpu)
                height(cpu, 20)
                self.assertEqual(xy(cpu), [(1, 2), (3, 4), (5, 6)] if mask & 4 else before)
                for addr in (0x78F94, 0x78F78, 0x78FA0):
                    floor = .25 if mask & 1 else .5
                    self.assertAlmostEqual(struct.unpack('<f', cpu.mem_read(addr + 8, 4))[0], floor)
                cpu = machine(image)
                cpu.reg_write(UC_ARM_REG_R0, 0)
                cpu.emu_start(0x1B87C, 0x1B880, count=10000)
                self.assertEqual(cpu.reg_read(UC_ARM_REG_PC), 0x1B880)
                self.assertEqual(xy(cpu), [(1, 2), (3, 4), (5, 6)] if mask & 2 else before)
                self.assertEqual(cpu.reg_read(UC_ARM_REG_SP), 0x70F000)

    def test_original_height_handler_reproduces_stale_xy(self):
        cpu = machine(SOURCE)
        before = xy(cpu)
        height(cpu, 80)
        self.assertEqual(xy(cpu), before)

    def test_height_captures_each_current_coordinate_frame(self):
        cpu = machine(self.patched())
        height(cpu, 80)
        self.assertEqual(xy(cpu), [(1, 2), (3, 4), (5, 6)])
        cpu.mem_write(0x3E8908, struct.pack('<8f', -7, 8, .6, -9, 10, .6, -11, 12))
        height(cpu, 30)
        self.assertEqual(xy(cpu), [(-7, 8), (-9, 10), (-11, 12)])

    def test_height_and_floor_behaviour_are_preserved(self):
        for value in (20, 25, 30, 80, 100, 255):
            with self.subTest(value=value):
                self.assertEqual(height(machine(SOURCE), value),
                                 height(machine(self.patched()), value))

    def test_height_clears_braking_without_changing_estimate_or_target_z(self):
        cpu = machine(self.patched())
        estimate = bytes(cpu.mem_read(0x3E8908, 32))
        height(cpu, 80)
        self.assertEqual(bytes(cpu.mem_read(0x3E8908, 32)), estimate)
        for offset in (0, 4, 24, 32, 36):
            self.assertEqual(bytes(cpu.mem_read(0x536D0 + offset, 4)), b'\0' * 4)
        self.assertEqual(bytes(cpu.mem_read(0x536EC, 2)), b'\0' * 2)
        for address in (0x78F94, 0x78F78, 0x78FA0):
            self.assertAlmostEqual(struct.unpack('<f', cpu.mem_read(address + 8, 4))[0], .8)

    def test_takeoff_rebases_after_original_yaw_setter_and_returns(self):
        from poshold_patch import TAKEOFF_HOOK
        cpu = machine(self.patched())
        cpu.reg_write(UC_ARM_REG_R0, 0)
        cpu.reg_write(UC_ARM_REG_R4, 0xAABBCCDD)
        cpu.reg_write(UC_ARM_REG_LR, 0x700200)
        cpu.emu_start(TAKEOFF_HOOK, 0x700200, count=10000)
        self.assertEqual(xy(cpu), [(1, 2), (3, 4), (5, 6)])
        self.assertEqual(cpu.reg_read(UC_ARM_REG_R4), 0xAABBCCDD)
        self.assertEqual(cpu.reg_read(UC_ARM_REG_SP), 0x70F000)

    def test_explicit_xy_plus_height_command_is_unchanged(self):
        outputs = []
        for binary in (SOURCE, self.patched()):
            cpu = machine(binary)
            # Start after the combined command's XY setter, at its altitude
            # setter call. Its explicit XY goals must survive this shared path.
            for address in (0x78F94, 0x78F78, 0x78FA0):
                cpu.mem_write(address, struct.pack('<2f', 10, -20))
            cpu.reg_write(UC_ARM_REG_R0, struct.unpack('<I', struct.pack('<f', .8))[0])
            cpu.emu_start(0x2D54C, 0x2D550, count=10000)
            self.assertEqual(cpu.reg_read(UC_ARM_REG_PC), 0x2D550)
            self.assertEqual(xy(cpu), [(10, -20)] * 3)
            outputs.append(bytes(cpu.mem_read(0x53000, 0x390000)))
        self.assertEqual(*outputs)

    def test_binary_changes_are_limited_to_hooks_and_rx_padding(self):
        patched = self.patched()
        self.assertEqual(len(patched), len(SOURCE))
        allowed = set()
        for start, size in ((164, 8), (0x1B87C - 0x10000, 4),
                            (0x2D5B0 - 0x10000, 4), (0x32330, 128)):
            allowed.update(range(start, start + size))
        self.assertTrue(all(i in allowed for i, (old, new)
                            in enumerate(zip(SOURCE, patched)) if old != new))

    def test_patcher_rejects_unknown_and_already_modified_binary(self):
        from poshold_patch import patch_pilot
        for invalid in (SOURCE[:-1], b'x' * len(SOURCE), self.patched()):
            with self.subTest(size=len(invalid)):
                with self.assertRaises(ValueError):
                    patch_pilot(invalid)


if __name__ == '__main__':
    unittest.main()
