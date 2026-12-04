// C++23 decay-copy at the very start of an expression statement. `auto(x)` here is read as the
// start of a declaration with a parenthesised declarator, so the member call becomes an ERROR
// (same at upstream HEAD). `auto(x)` / `auto{x}` in any other expression position parse.
void touch(const widget& w) {
    auto(w).refresh();
}
