// C23: typeof, typeof_unqual, _BitInt, auto inference, enums with fixed underlying type
#include <stdint.h>

enum color : unsigned char { RED, GREEN, BLUE };
enum flags : uint32_t {
    FLAG_NONE = 0,
    FLAG_READ = 1u << 0,
    FLAG_WRITE = 1u << 1,
};

typedef enum status : int { OK = 0, FAIL = -1 } status_t;

_BitInt(7) small_value;
unsigned _BitInt(128) big_value;
signed _BitInt(24) rgb;

void inference(void) {
    auto x = 42;
    auto pi = 3.14159;
    const auto name = "c23";
    typeof(x) y = x + 1;
    typeof_unqual(name) mutable_name = name;
    typeof(int[4]) array4;
    __typeof__(y) z = y;
    (void)pi; (void)mutable_name; (void)array4; (void)z;
}

#define SWAP(a, b) do { typeof(a) tmp_ = (a); (a) = (b); (b) = tmp_; } while (0)

int max_of(int a, int b) {
    typeof(a) result = a > b ? a : b;
    return result;
}

void typeof_expressions(int *p, int n) {
    typeof(*p) first = p[0];
    typeof(p + 1) next = p + 1;
    typeof_unqual(const int) plain = n;
    __typeof__(n * 2) twice = n * 2;
    (void)first; (void)next; (void)plain; (void)twice;
}

enum : unsigned short { ANON_A, ANON_B };
enum width : long long { WIDE = 1LL << 40 };
enum fwd_decl : int;
