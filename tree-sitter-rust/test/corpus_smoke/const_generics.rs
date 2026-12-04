//! Inline const blocks, const generics with defaults, const arguments.

pub struct Buffer<T, const N: usize = 16> {
    items: [T; N],
    len: usize,
}

impl<T: Copy + Default, const N: usize> Buffer<T, N> {
    pub const CAPACITY: usize = N;

    pub fn new() -> Self {
        Self { items: [T::default(); N], len: 0 }
    }

    pub fn is_full(&self) -> bool {
        self.len == N
    }
}

pub const N: usize = 4;

/// Const generic argument computed from a constant expression.
pub type Wider = Buffer<u8, { N + 1 }>;

pub const fn square(x: u32) -> u32 {
    x * x
}

pub fn uses_inline_const() -> [Vec<u8>; 4] {
    // Inline const block used as an array repeat operand.
    [const { Vec::new() }; 4]
}

pub const NINE: u32 = square(3);

pub fn const_in_patterns(x: u32) -> &'static str {
    match x {
        NINE => "nine",
        0 => "zero",
        _ => "other",
    }
}

pub fn assert_at_compile_time<T>() {
    const { assert!(std::mem::size_of::<u64>() == 8) };
    let _ = const { square(4) };
}

pub fn explicit_args() {
    let b: Buffer<u8, 8> = Buffer::new();
    let c = Buffer::<u16, { 2 * 4 }>::new();
    let d: Buffer<i32> = Buffer::new();
    let inferred: [u8; _] = [0; 3];
    let _ = (b.len, c.len, d.len, inferred, Buffer::<u8>::CAPACITY);
}

pub struct Matrix<const R: usize, const C: usize>([[f64; C]; R]);

impl<const R: usize, const C: usize> Matrix<R, C> {
    pub fn transpose(&self) -> Matrix<C, R> {
        let mut out = [[0.0; R]; C];
        for r in 0..R {
            for c in 0..C {
                out[c][r] = self.0[r][c];
            }
        }
        Matrix(out)
    }
}
