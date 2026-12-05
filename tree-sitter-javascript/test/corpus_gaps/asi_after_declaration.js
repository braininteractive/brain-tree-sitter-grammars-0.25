// Not fixed: a line starting with `/` after a declaration without initializer or an import.
// ECMAScript inserts a semicolon there (a regex cannot continue the statement), but the scanner
// cannot tell it apart from a division, so it does not. Lines starting with `(` or `[` are handled.
let pair
/,/.test(input)
