/* A conditional that splits an expression (here a `|` chain) is not supported, as upstream. */
static const struct cfg c = {
    .flags = FLAG_A |
#ifdef CONFIG_B
             FLAG_B |
#endif
             FLAG_C,
};
