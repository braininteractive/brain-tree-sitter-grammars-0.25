// Regex literals and a prefix `/` operator (case paths).

prefix operator /

prefix func / <Root, Value>(path: KeyPath<Root, Value>) -> KeyPath<Root, Value> {
    path
}

let digits = /^(\d+) items/
let spaced = /^ +(\d+)$/
let bracketed = /^]: (\d+)$/
let extended = #/\d+(?<unit>[a-z]+)/#

func scan(_ line: String) -> Int? {
    if let match = line.firstMatch(of: digits) {
        return Int(match.1)
    }
    return nil
}

func wire(_ reducer: Reducer) {
    let scoped = reducer.forEach(\.rows, action: /Action.rows)
    scoped.ifCaseLet(/State.loaded, action: /Action.loaded) {
        Loaded()
    }
    counts[case: /State.count]? += 1
    let half = total / 2
    print(half)
}
