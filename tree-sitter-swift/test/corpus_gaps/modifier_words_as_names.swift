// A declaration modifier's word used as a name where a statement may start: Swift reads `weak = nil`
// as an assignment to a variable named `weak` (the word is a modifier only before a declaration), but
// this grammar reads the modifier there, so the statement is an ERROR. The same holds for `unowned`,
// `indirect`, `override`, `convenience`, `required`, `dynamic`, `optional`, `mutating`, `nonmutating`,
// `distributed`, `macro`, `__owned`, `__shared` and `__consuming`, and for a closure parameter
// (`{ weak in }`). Elsewhere they are names already: `f(weak)`, `a.override`, `let required = 1`.
// Not supported: no real file of about 30,000 uses it, and reading these words as names where a
// statement may start costs 1,125 more large parse states (+18%), 1.3 MB of parser and about twice
// the compile time of the locals, outline, tags and textobjects queries.
func update() {
    weak = nil
    unowned.reset()
}
override = true
