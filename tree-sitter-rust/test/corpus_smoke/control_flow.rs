//! Labeled loops, break with values, match guards, bindings, range and slice patterns.

pub fn classify(n: i32) -> &'static str {
    match n {
        i32::MIN..=-1 => "negative",
        0 => "zero",
        x @ 1..=5 if x % 2 == 1 => "small odd",
        1..=5 => "small even",
        6..10 => "medium",
        10.. => "large",
    }
}

pub fn chars(c: char) -> u8 {
    match c {
        'a'..='z' | 'A'..='Z' => 1,
        '0'..='9' => 2,
        _ => 0,
    }
}

pub fn slices(xs: &[i32]) -> i32 {
    match xs {
        [] => 0,
        [one] => *one,
        [first, .., last] if first == last => *first,
        [first, rest @ ..] => first + slices(rest),
    }
}

pub fn find_pair(grid: &[Vec<i32>], target: i32) -> Option<(usize, usize)> {
    let found = 'outer: {
        for (r, row) in grid.iter().enumerate() {
            for (c, &v) in row.iter().enumerate() {
                if v == target {
                    break 'outer Some((r, c));
                }
            }
        }
        None
    };
    found
}

pub fn loops() -> u64 {
    let mut total = 0u64;
    let result = 'search: loop {
        let mut i = 0;
        'inner: while i < 100 {
            i += 1;
            if i % 3 == 0 {
                continue 'inner;
            }
            if i > 50 {
                break 'search total;
            }
            total += i;
        }
        break total * 2;
    };
    for (idx, value) in (0..10).rev().step_by(2).enumerate() {
        total += idx as u64 * value as u64;
    }
    result + total
}

#[derive(Debug)]
pub enum Shape {
    Circle { r: f64 },
    Rect { w: f64, h: f64 },
    Tri(f64, f64, f64),
}

pub fn area(s: &Shape) -> f64 {
    match *s {
        Shape::Circle { r } => std::f64::consts::PI * r * r,
        Shape::Rect { w, h: height } if w == height => w * w,
        Shape::Rect { w, .. } if w < 0.0 => 0.0,
        Shape::Rect { ref w, ref h } => w * h,
        Shape::Tri(a, b, c) => {
            let s = (a + b + c) / 2.0;
            (s * (s - a) * (s - b) * (s - c)).sqrt()
        }
    }
}

pub fn parse_all(inputs: &[&str]) -> Result<Vec<u32>, std::num::ParseIntError> {
    let mut out = Vec::with_capacity(inputs.len());
    for s in inputs {
        out.push(s.trim().parse::<u32>()?);
    }
    Ok(out)
}

pub fn tuple_and_refs(pair: &(i32, Option<&str>)) -> i32 {
    match pair {
        (n, Some(_)) | (n, None) if *n > 0 => *n,
        &(n, _) => -n,
    }
}
