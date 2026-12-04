// Not fixed: `yield` as an ordinary identifier in sloppy-mode, non-generator code.
function f(yield) {}
var { x: yield } = foo;
