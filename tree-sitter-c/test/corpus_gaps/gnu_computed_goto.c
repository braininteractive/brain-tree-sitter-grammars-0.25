/* GNU extension (not ISO C23): labels as values and computed goto. */
void dispatch(const unsigned char *code) {
    static void *table[] = { &&op_add, &&op_halt };
    goto *table[*code++];
op_add:
    goto *table[*code++];
op_halt:
    return;
}
