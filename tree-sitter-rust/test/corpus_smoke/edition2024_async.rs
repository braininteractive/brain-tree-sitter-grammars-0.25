//! Edition 2024: async closures, async fn in traits, precise capturing.

use std::future::Future;
use std::pin::Pin;

/// A service whose handler is an async fn declared directly in the trait.
pub trait Service {
    type Error;

    async fn call(&self, request: String) -> Result<String, Self::Error>;

    /// Return-position `impl Trait` in a trait, with precise capturing.
    fn names(&self) -> impl Iterator<Item = &str> + use<'_, Self>;
}

pub struct Echo {
    prefix: String,
}

impl Service for Echo {
    type Error = std::convert::Infallible;

    async fn call(&self, request: String) -> Result<String, Self::Error> {
        Ok(format!("{}{}", self.prefix, request))
    }

    fn names(&self) -> impl Iterator<Item = &str> + use<'_> {
        self.prefix.split(',')
    }
}

/// Precise capturing on a free function: captures `'a` and `T` only.
pub fn borrow_first<'a, 'b, T: Clone>(xs: &'a [T], _ys: &'b [T]) -> impl Iterator<Item = T> + use<'a, T> {
    xs.iter().cloned()
}

/// Captures nothing at all.
pub fn counter() -> impl FnMut() -> u32 + use<> {
    let mut n = 0;
    move || {
        n += 1;
        n
    }
}

pub async fn run_all<F>(mut f: F) -> u32
where
    F: AsyncFnMut(u32) -> u32,
{
    let mut total = 0;
    for i in 0..3 {
        total += f(i).await;
    }
    total
}

pub async fn demo() {
    let base = 10;
    // Async closures.
    let add = async |x: u32| -> u32 { x + base };
    let total = run_all(add).await;

    let owned = String::from("owned");
    let consume = async move || {
        println!("{owned}");
    };
    consume().await;

    let boxed: Pin<Box<dyn Future<Output = u32>>> = Box::pin(async move { total * 2 });
    let value = boxed.await;
    assert!(value > 0);

    // Async blocks with explicit return types via turbofish.
    let fut = async {
        Ok::<_, std::io::Error>(value)
    };
    let _ = fut.await;
}
