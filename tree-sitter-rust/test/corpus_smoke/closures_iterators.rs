//! Closures, iterator chains, turbofish, `?` in closures, references.

use std::collections::HashMap;

pub fn word_counts(text: &str) -> Vec<(String, usize)> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    text.split_whitespace()
        .map(|w| w.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase())
        .filter(|w| !w.is_empty())
        .for_each(|w| *counts.entry(w).or_insert(0) += 1);

    let mut pairs: Vec<_> = counts.into_iter().collect();
    pairs.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    pairs
}

pub fn compose<A, B, C>(f: impl Fn(A) -> B, g: impl Fn(B) -> C) -> impl Fn(A) -> C {
    move |x| g(f(x))
}

pub fn parse_numbers(input: &str) -> Result<Vec<i64>, std::num::ParseIntError> {
    input
        .lines()
        .map(str::trim)
        .filter(|l| !l.starts_with('#'))
        .map(|l| l.parse::<i64>())
        .collect::<Result<Vec<_>, _>>()
}

pub fn closures() -> i32 {
    let add_one = |x| x + 1;
    let typed = |a: i32, b: i32| -> i32 { a * b };
    let mut counter = 0;
    let mut incr = || counter += 1;
    incr();
    incr();
    let captured = vec![1, 2, 3];
    let sum = move || captured.iter().sum::<i32>();
    let try_it = || -> Option<i32> {
        let v: Option<i32> = Some(3);
        Some(v? * 2)
    };
    add_one(typed(2, 3)) + sum() + counter + try_it().unwrap_or_default()
}

pub fn references(xs: &mut Vec<i32>) -> &[i32] {
    let first: &i32 = &xs[0];
    let copy = *first;
    let r: &mut Vec<i32> = &mut *xs;
    r.push(copy);
    let doubled: Vec<i32> = r.iter().copied().map(|x| x << 1).collect();
    let _ = doubled.iter().zip(r.iter()).fold(0, |acc, (a, b)| acc + a - b);
    &xs[..]
}

pub fn casts(x: f64) -> (u8, i64, usize) {
    (x as u8, x.round() as i64, (x as usize).saturating_sub(1))
}
