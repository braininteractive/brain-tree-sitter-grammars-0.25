// Stable Rust syntax: a where-predicate with an empty bound list.
// Mostly seen with `generic_const_exprs` well-formedness bounds.
fn f<T>()
where
    T:,
    [(); 1]:,
{
}
