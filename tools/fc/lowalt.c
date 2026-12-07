/* lowalt PILOT_PID [check|restore]      (no argument = patch)
 * Lets the stock pilot fly down to 25 cm. Patches the running process only (a reboot undoes it).
 *   0x18e04  height command floor      vmov.f32 s1,#0.5 -> #0.25
 *   0x1d588  height used to scale the optical flow speed, lower limit 0.4 m -> 0.25 m
 * Writes nothing unless both words hold exactly the stock or the patched value.
 * Build: zig cc -target arm-linux-musleabihf -mcpu=cortex_a7 -static -O2 -s -Wall -Wextra -Werror tools/fc/lowalt.c -o electron/fc/lowalt
 */
#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <fcntl.h>
#include <unistd.h>

static const struct { uint32_t addr, stock, low; const char *name; } words[] = {
  { 0x18e04, 0xeef60a00, 0xeef50a00, "height floor" },
  { 0x1d588, 0x3ecccccd, 0x3e800000, "flow scale floor" },
};

int main(int argc, char **argv) {
  if (argc < 2) return 2;
  const int restore = argc > 2 && !strcmp(argv[2], "restore");
  const int check = argc > 2 && !strcmp(argv[2], "check");
  if (argc > 2 && !restore && !check) return 2;
  char path[64];
  snprintf(path, sizeof path, "/proc/%d/mem", atoi(argv[1]));
  int fd = open(path, check ? O_RDONLY : O_RDWR);
  if (fd < 0) { perror(path); return 1; }
  uint32_t now[2];
  for (int i = 0; i < 2; ++i) {
    if (pread(fd, &now[i], 4, words[i].addr) != 4) { perror("read"); return 1; }
    if (now[i] != words[i].stock && now[i] != words[i].low) {
      printf("REFUSED %s: unexpected %08x\n", words[i].name, (unsigned)now[i]);
      return 1;
    }
  }
  if (check) {
    const int low = (now[0] == words[0].low) + (now[1] == words[1].low);
    printf("STATE %s\n", low == 2 ? "low" : low == 0 ? "stock" : "partial");
    return 0;
  }
  for (int i = 0; i < 2; ++i) {
    const uint32_t want = restore ? words[i].stock : words[i].low;
    uint32_t back = 0;
    if (pwrite(fd, &want, 4, words[i].addr) != 4 || pread(fd, &back, 4, words[i].addr) != 4 || back != want) {
      printf("FAILED %s\n", words[i].name);
      return 1;
    }
    printf("OK %s %08x -> %08x\n", words[i].name, (unsigned)now[i], (unsigned)back);
  }
  return 0;
}
