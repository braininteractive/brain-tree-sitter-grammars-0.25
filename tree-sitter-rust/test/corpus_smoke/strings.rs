//! Every kind of string, char and byte literal with escapes.

pub fn strings() -> Vec<String> {
    let plain = "plain";
    let escapes = "tab\tnewline\nquote\"backslash\\nul\0";
    let unicode = "snowman \u{2603} and emoji \u{1F600}";
    let hex = "\x41\x42\x7F";
    let continued = "first line \
                     continued line";
    let multiline = "spans
multiple lines";
    let raw = r"C:\no\escapes";
    let raw_hash = r#"she said "hi""#;
    let raw_many = r###"contains "## inside"###;
    let interp = format!("{plain}-{escapes:?}-{}", unicode.len());
    vec![
        plain.to_owned(),
        escapes.into(),
        unicode.to_string(),
        hex.into(),
        continued.into(),
        multiline.into(),
        raw.into(),
        raw_hash.into(),
        raw_many.into(),
        interp,
    ]
}

pub fn bytes() -> usize {
    let b: &[u8] = b"bytes\x00\xff\n";
    let rb: &[u8] = br"raw\bytes";
    let rbh: &[u8] = br#"raw "quoted" bytes"#;
    let byte = b'a';
    let byte_escape = b'\n';
    let byte_hex = b'\x7f';
    let byte_quote = b'\'';
    b.len() + rb.len() + rbh.len() + (byte + byte_escape + byte_hex + byte_quote) as usize
}

pub fn chars() -> [char; 8] {
    [
        'a',
        '\n',
        '\'',
        '\\',
        '\u{10FFFF}',
        '\x41',
        'é',
        '"',
    ]
}

pub fn lifetimes_vs_chars<'a>(s: &'a str) -> (&'a str, char) {
    (s, 'a')
}
