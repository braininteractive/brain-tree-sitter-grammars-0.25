// A key path whose first component force-unwraps the root: `\.!`.
// The scanner reads `.!` as one custom operator, so the key path ends at `\` and the
// operator is an ERROR. `\.foo!` and `\.?.foo` are unaffected.
func scope(_ store: Store) {
    store.scope(state: \.!, action: \.self)
}
