// Stable Rust syntax: empty generic parameter and argument lists.
struct Unit<>;
impl<> Unit<> {}
fn f<>() {}
