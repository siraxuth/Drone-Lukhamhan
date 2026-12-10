# Native position target reset for pilot 123

The 10 December flight log showed a height-only mission reusing a previous
relative XY goal (Y target -0.10 m versus estimated Y +1.27 m). The native
Nano height handler changes the altitude goal without capturing current XY.
This can command lateral movement after a crash and relaunch. It does not
establish the cause of every recorded attitude-limit stop.

`poshold_patch.py` accepts only SHA-256
`f14d706b12db3bc49e42bde552cbb2c37ec47d71f3569148c9751e5ae5acef7b`.
It redirects two calls into verified unused RX padding, extends that ELF load
segment, and preserves the original entry point, sections and other segments.

- At `0x2d5b0`, the Nano height-only path captures current absolute, local and
  relative XY through native `control_set_pos_ned_target_curr` (`0x15fac`),
  clears native braking state (`0x1a664`), then calls the original altitude
  setter (`0x18df8`) with its original argument. The separate combined XY/Z
  mission call remains unchanged.
- At `0x1b87c`, takeoff still calls its original yaw target setter, then
  captures XY and clears braking state once after the native pre-spin phase.

These hooks run within the pilot's existing flight loop. They do not depend
on the separate helper's 2.5-second safe-state timer, and do not change either
Arduino `wait(3000)` interval. The old helper and its safety gates remain.
The existing 25 cm altitude/flow floors and buzzer are preserved.

Build from the private backup with `build_poshold_image.py`. This tool requires
the exact source rootfs hash and uses a SquashFS pseudo archive. It verifies
that only pilot contents change and that all files, devices, symlinks,
ownership, modes and timestamps are preserved. No build script flashes a FC.

Run ARM regression tests with the optional Unicorn Python package:

```sh
python tools/fc/test_poshold_patch.py /private/path/to/original/pilot
python tools/fc/build_poshold_image.py /private/path/to/before-mtd2.bin \
  /private/path/to/poshold-v3-mtd2.bin --squashfs-tools /path/to/squashfs-tools
```

Tests reproduce the original stale goals, exercise the native height handler
and both hooks, verify height clamping and repeated target capture, preserve
explicit XY/Z commands, and reject unknown or already-patched binaries.
Emulation and flash readback do not constitute a flight test.
