// C23: labels before declarations and at end of block, empty initializers
#include <string.h>

struct point { int x, y; };

int labels(int n) {
    if (n < 0)
        goto negative;
    int result = n * 2;
start:
    int doubled = result;
    if (doubled > 100)
        goto done;
    result += 1;
    goto start;
negative:
    return -1;
done:
}

void empty_init(void) {
    int zero = {};
    int arr[10] = {};
    struct point p = {};
    struct point *pp = &(struct point){};
    const int *table = (static const int[]){ 1, 2, 3 };
    (void)zero; (void)arr; (void)p; (void)pp; (void)table;
}

void loops(int *v, int n) {
    for (int i = 0; i < n; ++i) {
        if (v[i] == 0) continue;
        if (v[i] < 0) break;
        v[i] *= 2;
    }
    int j = 0;
    while (j < n) j++;
    do { j--; } while (j > 0);
}
