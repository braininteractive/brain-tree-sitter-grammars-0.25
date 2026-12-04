//! macro_rules with every fragment specifier and every invocation delimiter.

macro_rules! fragments {
    (
        $b:block
        $e:expr,
        $e21:expr_2021,
        $i:ident,
        $it:item
        $lt:lifetime
        $lit:literal
        #[$m:meta]
        $p:pat,
        $pp:pat_param |
        $path:path,
        $s:stmt;
        $t:tt
        $ty:ty,
        $v:vis
    ) => {};
}

macro_rules! hashmap {
    () => { ::std::collections::HashMap::new() };
    ($($key:expr => $value:expr),+ $(,)?) => {{
        let mut map = ::std::collections::HashMap::new();
        $( map.insert($key, $value); )+
        map
    }};
}

macro_rules! make_struct {
    ($vis:vis struct $name:ident { $($field:ident : $ty:ty),* $(,)? }) => {
        $vis struct $name {
            $(pub $field: $ty),*
        }
    };
}

macro_rules! count {
    () => { 0usize };
    ($head:tt $($tail:tt)*) => { 1usize + count!($($tail)*) };
}

make_struct!(pub struct Point { x: f64, y: f64 });

macro_rules! nothing {
    () => {};
}

pub(crate) use nothing;

fn invocations() {
    let v = vec![1, 2, 3];
    let m = hashmap! { "a" => 1, "b" => 2 };
    let n = count!(a b c);
    println!("{} {:?} {n}", v.len(), m.get("a"));
    assert_eq!(n, 3, "count was {}", n);
    let s = format!("{0:>8.2}|{name:#x}", 3.14159, name = 255);
    debug_assert!(!s.is_empty());
    let _ = matches!(v.first(), Some(&x) if x > 0);
    thread_local! {
        static DEPTH: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
    }
    std::arch::asm!("nop", options(nomem, nostack));
    let _ = core::mem::offset_of!(Point, y);
}

#[macro_export]
macro_rules! with_attrs {
    ($(#[$attr:meta])* $name:ident) => {
        $(#[$attr])*
        fn $name() {}
    };
}

with_attrs!(#[inline] #[must_use] generated);
