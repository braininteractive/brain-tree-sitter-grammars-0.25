/* C23 standard attributes */
#include <stdio.h>
#include <stdlib.h>

[[nodiscard]] int compute(int x);
[[nodiscard("check the status")]] int open_resource(const char *path);
[[deprecated]] void old_api(void);
[[deprecated("use new_api instead")]] void legacy_api(void);
[[noreturn]] void die(const char *msg);
[[reproducible]] int square(int x);
[[unsequenced]] int cube(int x);

int compute([[maybe_unused]] int x) {
    [[maybe_unused]] int unused = 0;
    return x * 2;
}

void die(const char *msg) {
    fputs(msg, stderr);
    exit(1);
}

int classify(int v) {
    switch (v) {
    case 0:
        return 0;
    case 1:
        [[fallthrough]];
    case 2:
        return 2;
    default:
        return -1;
    }
}

struct [[nodiscard]] handle {
    int fd;
};

enum [[deprecated]] old_enum { OLD_A, OLD_B };

union [[maybe_unused]] number { int i; double d; };

enum level {
    LOW,
    MEDIUM [[deprecated("use HIGH")]],
    HIGH = 10,
};

void consume(int * [[gnu::nonnull]] p);
int value [[maybe_unused]] = 3;

[[gnu::always_inline]] static inline int fast(int a) { return a + 1; }
