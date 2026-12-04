// Not fixed: a line starting with `(`, `[` or `/` after a declaration without initializer, an
// import, or import attributes. ECMAScript inserts a semicolon there (the token cannot continue
// the statement), but the scanner cannot tell this apart from `a\n(b)` (a call), so it does not.
let pair
[pair] = split(input)
var frameId

(function () {
  frameId = 1
}())
