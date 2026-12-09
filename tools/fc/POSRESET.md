# RCSA POSHOLD reset helper

This helper is for the RCSA EDU / Ghost II FC running the recognized pilot 123
build. It runs on the flight controller, not on the Nano.

After the FC reports a successful accelerometer calibration (`2 -> 1`), the
helper waits until the FC is disarmed, has valid attitude data, is level within
5 degrees, and reports near-zero optical-flow velocity for 2.5 seconds. It
then clears the POSHOLD state fields at `0x536d0` that the pilot itself clears
when initializing POSHOLD. It also detects a roll or pitch of at least 60
degrees sustained for 200 ms; after that flip, it performs the same clear once
the FC is disarmed, level, and still for 2.5 seconds. This recovery path does
not depend on the Nano receiving a one-shot upright event or a calibration
edge. It does not change the pilot executable or persistent FC configuration.
For calibration-only resets, the safe state must arrive within 30 seconds;
flip recovery stays pending until the FC reaches the safe state.

The autorun starts the helper after `pilot`; logs go to `/tmp/rcsa-posreset.log`.
The helper checks the pilot signature before accessing its memory and has a
read-only `check` mode for bench-state inspection.

Build the ARM helper with:

```sh
clang --target=arm-linux-musleabi -marm -Os -Wall -Wextra -Werror \
  -ffreestanding -fno-stack-protector -nostdlib -static -fuse-ld=lld \
  tools/fc/posreset.c -o posreset
```

The sealed image is packaged as `electron/fc/studio.enc`. Its rootfs SHA-256 is
recognized by both the Electron and Tauri FC managers. Keep the matching
factory `mtd2` backup available to the app so it can restore the original image.
