// A range pattern whose start is a parenthesized expression.
// `(limit + 1)` is read as a tuple pattern, which wins over the tuple expression in a
// `case`, so the `...` that follows it is an ERROR. Supporting it would need the tuple
// pattern and the tuple expression to be explored side by side for every parenthesized
// pattern. An implicit-member start (`case .min ..< 0:`) does parse.
func size(of n: Int, limit: Int, max: Int) -> Int {
    switch n {
    case (limit + 1)...max:
        return 2
    case (2 * limit)..<(4 * limit):
        return 3
    default:
        return 1
    }
}
