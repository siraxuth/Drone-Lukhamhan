/*
 * RCSA EDU pilot 123 helper.
 * After a successful FC accelerometer calibration, clear the same POSHOLD
 * controller state that pilot's own poshold-init path clears. This runs on
 * the FC, never on the Nano. It only writes while the FC reports disarmed,
 * valid/upright attitude, and near-zero horizontal optical-flow velocity.
 *
 * Build:
 * clang --target=arm-linux-musleabi -marm -Os -Wall -Wextra -Werror \
 *   -ffreestanding -fno-stack-protector -nostdlib -static -fuse-ld=lld \
 *   tools/fc/posreset.c -o posreset
 */
typedef unsigned char Byte;
typedef unsigned int U32;

static long call(long number, long first, long second, long third)
{
    register long r0 __asm__("r0") = first;
    register long r1 __asm__("r1") = second;
    register long r2 __asm__("r2") = third;
    register long r7 __asm__("r7") = number;
    __asm__ volatile("svc 0" : "+r"(r0) : "r"(r1), "r"(r2), "r"(r7) : "memory");
    return r0;
}

enum {
    PILOT_SIGNATURE = 0x28860,
    CALIBRATION_STATE = 0x3e851c,
    PILOT_ARMED = 0x3e9134,
    ATTITUDE = 0x76f68,
    ATTITUDE_VALID = 0x76fcc,
    FLOW_VELOCITY = 0x53874,
    POSHOLD_STATE = 0x536d0,
    SAMPLE_MS = 100,
    INVERTED_HOLD_MS = 200,
    STABLE_MS = 2500,
    EVENT_TIMEOUT_MS = 30000,
};

#define INVERTED_ANGLE_BITS 0x42700000u /* 60 degrees */
#define FLOAT_INFINITY_BITS 0x7f800000u

static const U32 pilot_signature[] = {
    0xe59f300c, 0xe3a02001, 0xe5c30002,
    0xe5c32003, 0xe12fff1e, 0x000726c4
};

static void wait_sample(void)
{
    long duration[2] = {0, SAMPLE_MS * 1000000};
    while (call(162, (long)duration, (long)duration, 0) == -4) {}
}

static int transfer(long fd, long address, void *bytes, unsigned size, int write)
{
    if (call(19, fd, address, 0) != address) return 0;
    const long count = write ? call(4, fd, (long)bytes, size) : call(3, fd, (long)bytes, size);
    return count == (long)size;
}

static int read_byte(long fd, long address, Byte *value)
{
    return transfer(fd, address, value, 1, 0);
}

static U32 float_bits_at(const Byte bytes[4])
{
    return (U32)bytes[0] | ((U32)bytes[1] << 8) |
           ((U32)bytes[2] << 16) | ((U32)bytes[3] << 24);
}

static int read_float_bits(long fd, long address, U32 *value)
{
    Byte bytes[4];
    if (!transfer(fd, address, bytes, sizeof(bytes), 0)) return 0;
    *value = float_bits_at(bytes);
    return 1;
}

static int within_magnitude(U32 bits, U32 maximum)
{
    return (bits & 0x7fffffff) <= maximum;
}

static int at_least_magnitude(U32 bits, U32 minimum)
{
    const U32 magnitude = bits & 0x7fffffff;
    return magnitude >= minimum && magnitude < FLOAT_INFINITY_BITS;
}

static int inverted_pose(long fd)
{
    Byte valid;
    U32 roll, pitch;
    if (!read_byte(fd, ATTITUDE_VALID, &valid) || valid != 1 ||
        !read_float_bits(fd, ATTITUDE, &roll) ||
        !read_float_bits(fd, ATTITUDE + 4, &pitch)) return 0;
    return at_least_magnitude(roll, INVERTED_ANGLE_BITS) ||
           at_least_magnitude(pitch, INVERTED_ANGLE_BITS);
}

static int pilot_matches(long fd)
{
    U32 actual[sizeof(pilot_signature) / sizeof(pilot_signature[0])];
    return transfer(fd, PILOT_SIGNATURE, actual, sizeof(actual), 0) &&
           actual[0] == pilot_signature[0] && actual[1] == pilot_signature[1] &&
           actual[2] == pilot_signature[2] && actual[3] == pilot_signature[3] &&
           actual[4] == pilot_signature[4] && actual[5] == pilot_signature[5];
}

static int safe_to_reset(long fd)
{
    Byte armed, valid;
    U32 roll, pitch, vx, vy;
    if (!read_byte(fd, PILOT_ARMED, &armed) || armed != 0 ||
        !read_byte(fd, ATTITUDE_VALID, &valid) || valid != 1 ||
        !read_float_bits(fd, ATTITUDE, &roll) || !read_float_bits(fd, ATTITUDE + 4, &pitch) ||
        !read_float_bits(fd, FLOW_VELOCITY, &vx) || !read_float_bits(fd, FLOW_VELOCITY + 4, &vy))
        return 0;
    return within_magnitude(roll, 0x40a00000) && /* abs(roll) <= 5 degrees */
           within_magnitude(pitch, 0x40a00000) &&
           within_magnitude(vx, 0x3e19999a) &&   /* abs(flow velocity) <= 0.15 */
           within_magnitude(vy, 0x3e19999a);
}

static int clear_poshold(long fd)
{
    static const long words[] = {0x00, 0x04, 0x18, 0x20, 0x24};
    static const long bytes[] = {0x1c, 0x1d};
    const U32 zero_word = 0;
    const Byte zero_byte = 0;
    for (unsigned i = 0; i < sizeof(words) / sizeof(words[0]); ++i)
        if (!transfer(fd, POSHOLD_STATE + words[i], (void *)&zero_word, sizeof(zero_word), 1)) return 0;
    for (unsigned i = 0; i < sizeof(bytes) / sizeof(bytes[0]); ++i)
        if (!transfer(fd, POSHOLD_STATE + bytes[i], (void *)&zero_byte, sizeof(zero_byte), 1)) return 0;
    for (unsigned i = 0; i < sizeof(words) / sizeof(words[0]); ++i) {
        U32 actual;
        if (!transfer(fd, POSHOLD_STATE + words[i], &actual, sizeof(actual), 0) || actual != 0) return 0;
    }
    for (unsigned i = 0; i < sizeof(bytes) / sizeof(bytes[0]); ++i) {
        Byte actual;
        if (!transfer(fd, POSHOLD_STATE + bytes[i], &actual, sizeof(actual), 0) || actual != 0) return 0;
    }
    return 1;
}

static int parse_pid(const char *text)
{
    int pid = 0;
    if (!*text) return 0;
    for (; *text; ++text) {
        if (*text < '0' || *text > '9') return 0;
        pid = pid * 10 + (*text - '0');
        if (pid > 32768) return 0;
    }
    return pid > 1 ? pid : 0;
}

static int string_is(const char *actual, const char *expected)
{
    while (*expected) if (*actual++ != *expected++) return 0;
    return *actual == 0;
}

static void mem_path(char path[32], int pid)
{
    char digits[8];
    unsigned count = 0;
    do { digits[count++] = (char)('0' + pid % 10); pid /= 10; } while (pid && count < sizeof(digits));
    const char prefix[] = "/proc/";
    unsigned at = 0;
    for (unsigned i = 0; i < sizeof(prefix) - 1; ++i) path[at++] = prefix[i];
    while (count) path[at++] = digits[--count];
    const char suffix[] = "/mem";
    for (unsigned i = 0; i < sizeof(suffix); ++i) path[at++] = suffix[i];
}

static int option(const char *s, int min, int max)
{
    int n = 0;
    if (!*s) return -1;
    while (*s) {
        if (*s < '0' || *s > '9') return -1;
        n = n * 10 + *s++ - '0';
        if (n > max) return -1;
    }
    return n < min ? -1 : n;
}

static void report(const char *text)
{
    unsigned length = 0;
    while (text[length]) ++length;
    call(4, 1, (long)text, length);
}

__attribute__((used)) int run(long argc, char **argv)
{
    if (argc != 2 && argc != 5 && !(argc == 3 && string_is(argv[2], "check"))) return 1;
    const int pid = parse_pid(argv[1]);
    if (!pid) return 1;
    char path[32];
    mem_path(path, pid);
    const int inspect = argc == 3;
    const long fd = call(5, (long)path, inspect ? 0 : 2, 0); /* O_RDONLY for inspect, O_RDWR for monitor */
    if (fd < 0 || !pilot_matches(fd)) return 2;
    if (inspect) {
        const int safe = safe_to_reset(fd);
        report(safe ? "POSRESET: FC is disarmed/upright/stable\n" :
                      "POSRESET: FC is not in the safe reset state\n");
        return safe ? 0 : 5;
    }

    const int flags = argc == 5 ? option(argv[2], 0, 31) : 31;
    const int stable = argc == 5 ? option(argv[3], STABLE_MS, 5000) : STABLE_MS;
    const int timeout = argc == 5 ? option(argv[4], 10000, EVENT_TIMEOUT_MS) : EVENT_TIMEOUT_MS;
    if (flags < 0 || stable < 0 || timeout < 0) return 6;
    Byte last_state = 0;
    unsigned pending = 0, elapsed_ms = 0, stable_ms = 0;
    unsigned inverted_ms = 0, flip_stable_ms = 0;
    int flip_pending = 0;
    for (;;) {
        Byte state;
        if (!read_byte(fd, CALIBRATION_STATE, &state)) return 3;
        if ((flags & 1) && state != last_state) {
            if (state == 2) {
                pending = 1;
                elapsed_ms = 0;
                stable_ms = 0;
                if (flags & 16) report("POSRESET: FC calibration started\n");
            } else if (pending == 1 && state == 1) {
                pending = 2;
                elapsed_ms = 0;
                stable_ms = 0;
                if (flags & 16) report("POSRESET: calibration succeeded; waiting for disarmed/stable FC\n");
            } else if (state == 3 || state == 0) {
                pending = 0;
                elapsed_ms = 0;
                stable_ms = 0;
            }
            last_state = state;
        }

        if ((flags & 2) && inverted_pose(fd)) {
            if (inverted_ms < INVERTED_HOLD_MS) inverted_ms += SAMPLE_MS;
            if (inverted_ms >= INVERTED_HOLD_MS && !flip_pending) {
                flip_pending = 1;
                flip_stable_ms = 0;
                if (flags & 16) report("POSRESET: inverted pose detected; waiting for upright/disarmed FC\n");
            }
        } else {
            inverted_ms = 0;
        }

        if (flip_pending) {
            if (safe_to_reset(fd)) flip_stable_ms += SAMPLE_MS;
            else flip_stable_ms = 0;
            if (flip_stable_ms >= (unsigned)stable) {
                if (!clear_poshold(fd)) return 4;
                if (flags & 8) report("POSRESET: POSHOLD controller state cleared after upright recovery\n");
                flip_pending = 0;
                flip_stable_ms = 0;
                pending = 0;
                stable_ms = 0;
                elapsed_ms = 0;
            }
        }

        if (pending == 2) {
            if (safe_to_reset(fd)) stable_ms += SAMPLE_MS;
            else stable_ms = 0;
            if (stable_ms >= (unsigned)stable) {
                if (!clear_poshold(fd)) return 4;
                if (flags & 8) report("POSRESET: POSHOLD controller state cleared after calibration\n");
                pending = 0;
            } else {
                elapsed_ms += SAMPLE_MS;
                if (elapsed_ms > (unsigned)timeout) {
                    if (flags & 16) report("POSRESET: skipped; FC did not remain safely disarmed and stable\n");
                    pending = 0;
                }
            }
        }
        wait_sample();
    }
}

__attribute__((naked)) void _start(void)
{
    __asm__("ldr r0, [sp]\n add r1, sp, #4\n bl run\n mov r7, #1\n svc 0");
}
