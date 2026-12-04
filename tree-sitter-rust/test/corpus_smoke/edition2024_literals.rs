//! Edition 2024: C string literals, raw lifetimes, reserved `gen`.

use std::ffi::CStr;

const GREETING: &CStr = c"hello\tworld\n";
const RAW_C: &CStr = cr#"path\to\"thing""#;
const RAW_C2: &CStr = cr"no escapes \n here";
const ESCAPED_C: &CStr = c"\x41\u{00e9}";

// `gen` is a reserved keyword in edition 2024, so it must be written raw.
fn r#gen() -> u32 {
    4
}

// Raw lifetimes allow keywords as lifetime names.
fn pick<'r#fn, 'r#a>(x: &'r#fn str, _y: &'r#a str) -> &'r#fn str {
    x
}

struct Holder<'r#static_like> {
    text: &'r#static_like str,
}

fn literals() {
    let integer = 1_000_000u64;
    let hex = 0xff_u8;
    let octal = 0o755;
    let binary = 0b1010_1010;
    let float = 2.5e-3_f64;
    let tuple_index = (1, (2, 3)).1.0;
    let _ = (integer, hex, octal, binary, float, tuple_index);

    let value = r#gen();
    let holder = Holder { text: pick("a", "b") };
    let _ = (value, holder.text, GREETING, RAW_C, RAW_C2, ESCAPED_C);
}
