//! Traits, GATs, associated type bounds, impl Trait, dyn, where clauses, HRTB.

use std::fmt::{self, Debug, Display};
use std::ops::Deref;

pub trait LendingIterator {
    type Item<'a>
    where
        Self: 'a;

    fn next<'a>(&'a mut self) -> Option<Self::Item<'a>>;
}

pub trait Container {
    type Elem: Clone + Debug;
    const NAME: &'static str;

    fn get(&self, index: usize) -> Option<&Self::Elem>;

    fn first(&self) -> Option<&Self::Elem> {
        self.get(0)
    }
}

/// Associated type bounds in generic position.
pub fn sum_all<I>(iter: I) -> i64
where
    I: IntoIterator<Item: Into<i64>>,
{
    iter.into_iter().map(Into::into).sum()
}

pub fn print_all(items: impl IntoIterator<Item = impl Display>) -> String {
    items.into_iter().map(|i| i.to_string()).collect::<Vec<_>>().join(", ")
}

pub fn make_adder(n: i32) -> impl Fn(i32) -> i32 {
    move |x| x + n
}

pub fn boxed_debug(values: Vec<Box<dyn Debug + Send + 'static>>) -> usize {
    values.len()
}

pub fn apply<F>(f: F) -> usize
where
    F: for<'a> Fn(&'a str) -> &'a str,
{
    f("hello").len()
}

pub struct Wrapper<T: ?Sized>(Box<T>);

impl<T: ?Sized> Deref for Wrapper<T> {
    type Target = T;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl<T> Display for Wrapper<T>
where
    T: Display + ?Sized,
{
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Wrapper({})", &*self.0)
    }
}

pub trait Shape: Debug + Send + Sync {
    fn area(&self) -> f64;
}

pub trait Named: Shape {
    fn name(&self) -> String {
        format!("{self:?}")
    }
}

/// Trait upcasting from `dyn Named` to `dyn Shape`.
pub fn upcast(n: &dyn Named) -> &dyn Shape {
    n
}

pub fn never_returns() -> ! {
    loop {}
}

impl<T, U> Container for (T, U)
where
    T: Clone + Debug,
    U: Into<T> + Copy,
{
    type Elem = T;
    const NAME: &'static str = "pair";

    fn get(&self, index: usize) -> Option<&T> {
        if index == 0 { Some(&self.0) } else { None }
    }
}
