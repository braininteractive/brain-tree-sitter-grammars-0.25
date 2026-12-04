/* C11: atomics, threads, generic selections, static assertions, alignment */
#include <complex.h>
#include <stdalign.h>
#include <stdatomic.h>
#include <stdnoreturn.h>
#include <threads.h>

_Static_assert(sizeof(long) >= 4, "long is too small");

static _Atomic(unsigned long) total_bytes;
static _Atomic int active_workers = 0;
atomic_int ready = ATOMIC_VAR_INIT(0);
_Thread_local int worker_id;
static _Alignas(64) char cache_line[64];

struct queue {
    _Atomic(size_t) head;
    _Atomic(size_t) tail;
    alignas(64) void *slots[256];
};

_Noreturn void abort_worker(void);

static int worker(void *arg) {
    worker_id = *(int *)arg;
    atomic_fetch_add_explicit(&active_workers, 1, memory_order_relaxed);
    atomic_fetch_add(&total_bytes, 4096ul);
    atomic_store(&ready, 1);
    return 0;
}

int start_workers(int n) {
    thrd_t threads[8];
    int ids[8];
    for (int i = 0; i < n && i < 8; i++) {
        ids[i] = i;
        if (thrd_create(&threads[i], worker, &ids[i]) != thrd_success)
            return -1;
    }
    for (int i = 0; i < n && i < 8; i++)
        thrd_join(threads[i], NULL);
    return atomic_load(&active_workers);
}

#define abs_value(x) _Generic((x), \
    long: labs,                    \
    long long: llabs,              \
    default: abs)(x)

double _Complex rotate(double _Complex z) {
    return z * I;
}
