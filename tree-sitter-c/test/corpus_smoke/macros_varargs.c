/* Macros (object-like, function-like, multi-line) and variadic functions */
#include <stdarg.h>
#include <stdio.h>

#define PI 3.14159265358979
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define ARRAY_LEN(arr) (sizeof(arr) / sizeof((arr)[0]))
#define DEBUG_PRINT(fmt, ...)                         \
    do {                                              \
        fprintf(stderr, "[%s:%d] " fmt "\n",          \
                __FILE__, __LINE__, ##__VA_ARGS__);   \
    } while (0)

int sum_all(int count, ...) {
    va_list args;
    va_start(args, count);
    int total = 0;
    for (int i = 0; i < count; i++)
        total += va_arg(args, int);
    va_end(args);
    return total;
}

void logf_(const char *restrict fmt, ...) {
    va_list ap;
    va_start(ap);
    vfprintf(stderr, fmt, ap);
    va_end(ap);
}

int main(int argc, char *argv[]) {
    int values[] = {3, 1, 4, 1, 5};
    DEBUG_PRINT("count=%zu", ARRAY_LEN(values));
    printf("%d %f\n", MIN(argc, 2), PI);
    (void)argv;
    return sum_all(3, 1, 2, 3);
}
