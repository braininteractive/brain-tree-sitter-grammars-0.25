// C++23 (P2324) allows a label at the end of a compound statement. The C fork accepts it; the C++
// grammar keeps upstream's rule, because an empty label let `public:` inside a misread class body
// (`class EXPORT_MACRO Name { public: explicit Name(int); };`) end a statement and turned clean
// parses into errors.
int clamp(int v) {
    if (v < 0) goto done;
    v = v > 100 ? 100 : v;
done:
}
