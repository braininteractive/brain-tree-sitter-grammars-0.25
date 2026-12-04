/* Designated initializers, compound literals, _Generic */
#include <stdio.h>

struct config {
    const char *name;
    int port;
    struct { int x, y; } origin;
    int weights[4];
};

static const struct config defaults = {
    .name = "server",
    .port = 8080,
    .origin = { .x = 1, .y = 2 },
    .weights = { [0] = 1, [3] = 4 },
};

int lookup[256] = {
    ['a'] = 1,
    ['b'] = 2,
    [10 ... 20] = 3,
};

#define type_name(x) _Generic((x), \
    int: "int",                    \
    double: "double",              \
    char *: "string",              \
    default: "other")

void show(void) {
    struct config c = (struct config){ .name = "temp", .port = 1 };
    int *p = (int[]){ 1, 2, 3 };
    printf("%s %d %s\n", c.name, p[2], type_name(3.0));
    struct config copy = defaults;
    copy.origin.x += 10;
}
