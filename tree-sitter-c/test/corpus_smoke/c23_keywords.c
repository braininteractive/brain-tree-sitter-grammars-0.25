// C23: bool/true/false/nullptr as keywords, constexpr, static_assert, thread_local
#include <stddef.h>

constexpr int max_items = 128;
constexpr double ratio = 1.5;
constexpr unsigned char mask = 0xFFu;

static_assert(max_items > 0);
static_assert(sizeof(int) >= 4, "int must be at least 32 bits");
_Static_assert(1, "legacy spelling");

thread_local int tls_counter = 0;
static thread_local unsigned long per_thread_id;

alignas(16) unsigned char buffer[64];
alignas(double) char aligned_chars[8];

bool flag = true;
bool other = false;

int *find(int *items, size_t n, int value) {
    for (size_t i = 0; i < n; i++) {
        if (items[i] == value) {
            return &items[i];
        }
    }
    return nullptr;
}

size_t alignment(void) {
    return alignof(max_align_t) + _Alignof(long double);
}

nullptr_t make_null(void) {
    return nullptr;
}

bool is_null(void *p) {
    return p == nullptr;
}
