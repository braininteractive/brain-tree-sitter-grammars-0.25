/* Ordinary C: a small hash table with dynamic allocation */
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct entry {
    char *key;
    int value;
    struct entry *next;
} entry_t;

typedef struct {
    entry_t **buckets;
    size_t capacity;
    size_t count;
} table_t;

static uint64_t hash(const char *s) {
    uint64_t h = 14695981039346656037ULL;
    while (*s) {
        h ^= (unsigned char)*s++;
        h *= 1099511628211ULL;
    }
    return h;
}

table_t *table_new(size_t capacity) {
    table_t *t = malloc(sizeof *t);
    if (!t) return NULL;
    t->buckets = calloc(capacity, sizeof(entry_t *));
    t->capacity = capacity;
    t->count = 0;
    return t;
}

bool table_put(table_t *t, const char *key, int value) {
    size_t idx = hash(key) % t->capacity;
    for (entry_t *e = t->buckets[idx]; e; e = e->next) {
        if (strcmp(e->key, key) == 0) {
            e->value = value;
            return true;
        }
    }
    entry_t *e = malloc(sizeof(*e));
    if (e == NULL) return false;
    e->key = strdup(key);
    e->value = value;
    e->next = t->buckets[idx];
    t->buckets[idx] = e;
    t->count++;
    return true;
}

void table_free(table_t *t) {
    for (size_t i = 0; i < t->capacity; i++) {
        entry_t *e = t->buckets[i];
        while (e != NULL) {
            entry_t *next = e->next;
            free(e->key);
            free(e);
            e = next;
        }
    }
    free(t->buckets);
    free(t);
}

static inline int clamp(int v, int lo, int hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

extern volatile sig_atomic_t stop_flag;
static int counter;
const volatile int *const restrict reg_ptr;

int count_bits(unsigned v) {
    register int n = 0;
    while (v) {
        n += v & 1u;
        v >>= 1;
    }
    return n;
}
