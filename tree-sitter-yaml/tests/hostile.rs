//! Hostile-input regressions for the external scanner.
//!
//! (a) Deeply nested block mappings used to make `serialize` write past the
//!     runtime's 1024-byte buffer (the runtime aborts on its length assertion).
//! (b) Wherever the scanner found no token, the runtime fell back to the
//!     internal lexer, whose only token is a zero-width end-of-input: the parse
//!     stopped there and the rest of the file was dropped. The tree must now
//!     always reach the end of the input.
//! (c) Rows were 16-bit and wrapped after line 32,767.
//! (d) Indentation levels were 16-bit and wrapped past column 32,767.

use std::fs;
use std::path::PathBuf;

use tree_sitter::{Parser, Tree};

fn parse(source: &[u8]) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_yaml::LANGUAGE.into())
        .expect("Error loading YAML parser");
    parser.parse(source, None).expect("parser returned no tree")
}

fn assert_covers_input(tree: &Tree, source: &[u8], what: &str) {
    let root = tree.root_node();
    assert_eq!(
        root.end_byte(),
        source.len(),
        "{what}: the tree stops at byte {} of {} ({} at {}:{})",
        root.end_byte(),
        source.len(),
        root.kind(),
        root.end_position().row + 1,
        root.end_position().column + 1
    );
}

fn smoke_corpus() -> Vec<u8> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.unwrap().path())
        .collect();
    paths.sort();
    let files: Vec<Vec<u8>> = paths.iter().map(|p| fs::read(p).unwrap()).collect();
    files.join(&b"\n"[..])
}

#[test]
fn deep_indentation_does_not_overflow_the_serialization_buffer() {
    let source: Vec<u8> = (0..2000)
        .flat_map(|i| {
            let mut line = vec![b' '; i];
            line.extend_from_slice(b"a:\n");
            line
        })
        .collect();
    let tree = parse(&source);
    assert_covers_input(&tree, &source, "2,000 nested mappings");

    // Within the levels the state can hold, nesting stays exact and error-free.
    let source: Vec<u8> = (0..200)
        .flat_map(|i| {
            let mut line = vec![b' '; i];
            line.extend_from_slice(b"a:\n");
            line
        })
        .collect();
    let tree = parse(&source);
    assert!(
        !tree.root_node().has_error(),
        "200 nested mappings must parse cleanly"
    );
}

#[test]
fn concatenated_smoke_corpus_is_parsed_to_the_end() {
    let corpus = smoke_corpus();
    let mut source = Vec::new();
    for _ in 0..3 {
        source.extend_from_slice(&corpus);
        source.push(b'\n');
    }
    let tree = parse(&source);
    assert_covers_input(&tree, &source, "smoke corpus x3");
}

#[test]
fn a_stray_directive_only_damages_its_own_region() {
    let source = b"a: 1\n%YAML 1.2\nb: 2\nc: [3, 4]\n";
    let tree = parse(source);
    assert_covers_input(&tree, source, "stray directive");
    assert!(tree.root_node().has_error());
    let sexp = tree.root_node().to_sexp();
    assert!(
        sexp.contains("flow_sequence"),
        "the mapping after the stray directive is lost: {sexp}"
    );
}

#[test]
fn a_nul_byte_is_not_the_end_of_the_input() {
    let source = b"a: 1\n\0\nb: [2, 3]\n";
    let tree = parse(source);
    assert_covers_input(&tree, source, "NUL byte");
}

#[test]
fn rows_past_32767_keep_their_meaning() {
    // Rows were 16-bit: from line 32,768 on, every same-row / next-row test
    // in the scanner went wrong and the rest of the file was an ERROR.
    let mut source = Vec::new();
    for i in 0..40_000 {
        source.extend_from_slice(format!("key{i}:\n  - item {i}\n").as_bytes());
    }
    let tree = parse(&source);
    assert_covers_input(&tree, &source, "80,000 lines");
    assert!(
        !tree.root_node().has_error(),
        "a long valid file must parse cleanly"
    );
}

fn assert_clean(source: &[u8], what: &str) -> Tree {
    let tree = parse(source);
    assert_covers_input(&tree, source, what);
    assert!(
        !tree.root_node().has_error(),
        "{what}: the tree has an ERROR or MISSING node"
    );
    tree
}

#[test]
fn rows_past_the_16_bit_limit_with_both_line_endings() {
    // 32,769 LF lines; then 16,385 CRLF lines (CR and LF each end a row in
    // the scanner, so that is 32,770 rows too).
    let lf: String = (0..32_769).map(|i| format!("k{i}: v\n")).collect();
    assert_clean(lf.as_bytes(), "32,769 LF lines");
    let crlf: String = (0..16_385).map(|i| format!("k{i}: v\r\n")).collect();
    assert_clean(crlf.as_bytes(), "16,385 CRLF lines");
}

fn deep_indent(newline: &str) -> String {
    const N: usize = 40_000;
    [
        "a:".to_string(),
        format!("{}b:", " ".repeat(N)),
        format!("{}c: v", " ".repeat(N + 1)),
        format!("{}d: w", " ".repeat(N)),
        "e: x".to_string(),
        String::new(),
    ]
    .join(newline)
}

#[test]
fn indentation_past_column_32767_keeps_its_meaning() {
    // Indentation levels were 16-bit: a block at column 40,000 was recorded
    // at a negative column and its lines came out as an ERROR.
    for (newline, what) in [("\n", "LF"), ("\r\n", "CRLF")] {
        let source = deep_indent(newline);
        let tree = assert_clean(source.as_bytes(), what);
        // `b` and `d` are pairs of the same mapping at column 40,000; `c` is
        // nested in `b`; `e` is back in the top-level mapping.
        let top = tree.root_node().child(0).unwrap().child(0).unwrap().child(0).unwrap();
        assert_eq!(top.kind(), "block_mapping", "{what}");
        assert_eq!(top.named_child_count(), 2, "{what}: top-level pairs a, e");
        let inner = top
            .named_child(0)
            .unwrap()
            .child_by_field_name("value")
            .unwrap()
            .named_child(0)
            .unwrap();
        assert_eq!(inner.kind(), "block_mapping", "{what}");
        assert_eq!(inner.start_position().column, 40_000, "{what}");
        assert_eq!(inner.named_child_count(), 2, "{what}: pairs b, d at column 40,000");
    }

    // Nesting that goes past column 32,767 in steps of 300 columns: every
    // level of the stack is kept with its full width across serialization.
    let source: String = (0..120)
        .map(|i| format!("{}a:\n", " ".repeat(i * 300)))
        .collect::<String>()
        + "end: 1\n";
    let tree = assert_clean(source.as_bytes(), "120 levels, 300 columns apart");
    let sexp = tree.root_node().to_sexp();
    assert_eq!(sexp.matches("(block_mapping ").count(), 120);
}
