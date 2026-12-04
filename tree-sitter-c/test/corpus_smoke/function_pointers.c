/* Function pointers, callbacks, typedefs and dispatch tables */
#include <stdlib.h>

typedef int (*binary_op)(int, int);
typedef void (*callback_t)(void *ctx, int status);

static int add(int a, int b) { return a + b; }
static int sub(int a, int b) { return a - b; }

static binary_op ops[] = { add, sub };

int (*select_op(int which))(int, int) {
    return ops[which];
}

void run(callback_t cb, void *ctx) {
    cb(ctx, 0);
    (*cb)(ctx, 1);
}

int compare_ints(const void *a, const void *b) {
    const int *x = a, *y = b;
    return (*x > *y) - (*x < *y);
}

void sort(int *v, size_t n) {
    qsort(v, n, sizeof *v, compare_ints);
    void (*free_fn)(void *) = free;
    (void)free_fn;
}

struct vtable {
    void (*destroy)(void *self);
    int (*size)(const void *self);
};
