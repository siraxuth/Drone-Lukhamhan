/* Rewrites the RCSA EDU flight controller rootfs (/dev/mtd2). Runs from /tmp (RAM).
 * usage: fcflash NEXT_IMAGE [write]
 * Without "write" it only counts the sectors that would change. The host identifies mtd2 beforehand.
 * Build: clang --target=arm-linux-musleabi -marm -Os -Wall -Wextra -Werror -ffreestanding \
 *   -fno-stack-protector -nostdlib -static -fuse-ld=lld tools/fc/fcflash.c -o electron/fc/fcflash
 */
typedef unsigned char Byte;
typedef unsigned U32;

enum { SECTOR = 4096, ROOT_SIZE = 0x25c000 };
#define MEMERASE 0x40084d02u

static long sys(long n, long a, long b, long c)
{
    register long r0 __asm__("r0") = a, r1 __asm__("r1") = b;
    register long r2 __asm__("r2") = c, r7 __asm__("r7") = n;
    __asm__ volatile("svc 0" : "+r"(r0) : "r"(r1), "r"(r2), "r"(r7) : "memory");
    return r0;
}

/* The new image is read from /tmp, which is RAM, so nothing comes from the root filesystem being rewritten.
 * One sector at a time keeps memory use small on this 29 MB board. */
static Byte want[SECTOR], seen[SECTOR];

static void say(const char *text)
{
    long length = 0;
    while (text[length]) length++;
    sys(4, 1, (long)text, length);
}

static int transfer(long number, long fd, long offset, Byte *data)
{
    if (sys(19, fd, offset, 0) != offset) return 0;
    for (long done = 0; done < SECTOR;) {
        const long n = sys(number, fd, (long)(data + done), SECTOR - done);
        if (n <= 0) return 0;
        done += n;
    }
    return 1;
}

static long open_image(const char *path)
{
    const long fd = sys(5, (long)path, 0, 0);
    return fd >= 0 && sys(19, fd, 0, 2) == ROOT_SIZE ? fd : -1;
}

static int equal(const Byte *a, const Byte *b)
{
    for (int i = 0; i < SECTOR; i++) if (a[i] != b[i]) return 0;
    return 1;
}

static int matches(long root, long image)
{
    for (long offset = 0; offset < ROOT_SIZE; offset += SECTOR)
        if (!transfer(3, root, offset, seen) || !transfer(3, image, offset, want) || !equal(seen, want)) return 0;
    return 1;
}

static int write_sector(long root, long offset)
{
    for (int attempt = 0; attempt < 3; attempt++) {
        const struct { U32 start, length; } erase = {(U32)offset, SECTOR};
        if (sys(54, root, MEMERASE, (long)&erase) < 0) continue;
        if (!transfer(4, root, offset, want)) continue;
        if (transfer(3, root, offset, seen) && equal(seen, want)) return 1;
    }
    return 0;
}

__attribute__((used)) int run(long argc, char **argv)
{
    if (argc != 2 && argc != 3) { say("FAIL usage\n"); return 1; }
    /* Keep going if the USB cable or the ADB session drops in the middle. */
    static const long ignore[8] = {1};
    register long r0 __asm__("r0") = 1, r1 __asm__("r1") = (long)ignore;
    register long r2 __asm__("r2") = 0, r3 __asm__("r3") = 8, r7 __asm__("r7") = 174;
    __asm__ volatile("svc 0" : "+r"(r0) : "r"(r1), "r"(r2), "r"(r3), "r"(r7) : "memory"); /* SIGHUP */
    r0 = 13; r7 = 174; r1 = (long)ignore;
    __asm__ volatile("svc 0" : "+r"(r0) : "r"(r1), "r"(r2), "r"(r3), "r"(r7) : "memory"); /* SIGPIPE */

    const long next = open_image(argv[1]);
    if (next < 0) { say("FAIL image\n"); return 2; }
    const int writing = argc == 3 && argv[2][0] == 'w';
    const long root = sys(5, (long)"/dev/mtd2", writing ? 2 : 0, 0);
    if (root < 0) { say("FAIL open\n"); return 3; }
    if (!writing) {
        say(matches(root, next) ? "CHECK-OK same\n" : "CHECK-OK differs\n");
        return 0;
    }

    say("WRITING\n");
    for (long offset = ROOT_SIZE - SECTOR; offset >= 0; offset -= SECTOR) {
        /* seen = what this sector holds now, want = what it must become */
        if (!transfer(3, root, offset, seen) || !transfer(3, next, offset, want)) { say("FAIL read\n"); return 5; }
        if (equal(seen, want)) continue;
        if (!write_sector(root, offset)) { say("FAIL write\n"); return 5; }
        if (offset % (64 * SECTOR) == 0) say(".\n");
    }
    if (!matches(root, next)) { say("FAIL verify\n"); return 6; }
    say("WRITE-OK\n");
    sys(36, 0, 0, 0);                                      /* sync */
    sys(88, 0xfee1dead, 672274793, 0x01234567);            /* reboot */
    return 0;
}

__attribute__((naked)) void _start(void)
{
    __asm__("ldr r0, [sp]\n add r1, sp, #4\n bl run\n mov r7, #1\n svc 0");
}
