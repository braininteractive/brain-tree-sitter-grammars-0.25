/* Structs, unions, bit-fields, flexible array members, anonymous members */
#include <stddef.h>
#include <stdint.h>

struct node {
    int value;
    struct node *next;
};

typedef struct {
    uint8_t version : 4;
    uint8_t ihl : 4;
    uint16_t length;
} ip_header;

union value {
    int i;
    float f;
    char bytes[sizeof(int)];
};

struct packet {
    size_t len;
    union {
        uint32_t word;
        uint8_t octet[4];
    };
    struct {
        int a, b;
    } inner;
    unsigned char payload[];
};

typedef union value value_t;

static size_t list_length(const struct node *head) {
    size_t n = 0;
    for (const struct node *it = head; it != NULL; it = it->next)
        n++;
    return n;
}

int sum_inner(struct packet *pkt) {
    return pkt->inner.a + pkt->inner.b + (int)offsetof(struct packet, payload);
}
