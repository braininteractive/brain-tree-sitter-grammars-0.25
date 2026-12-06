// Not fixed: an arrow function with a block body, then a line starting with `(` or `[`.
// ECMAScript inserts a semicolon after the `}` (an arrow function cannot be called or indexed
// without parentheses); this grammar reads the arrow as the callee or the object.
const log = (x) => { console.log(x) }
[1, 2].forEach(log)
