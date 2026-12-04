// Conditionals and X-macro lines between brace-initializer elements parse in the C fork, not in C++:
// in C++ `{` opens blocks and braced initializers almost everywhere, and the extra directive states
// derailed error recovery on real C++ code. `#embed` inside braces does parse.
static const int table[] = {
    1,
#ifdef WITH_TWO
    2,
#endif
    3,
};
