//! Regression tests for external-scanner robustness fixes (fork.13).
//!
//! - The scanner state (indentation and container stacks) grew without bound
//!   and was serialized past the end of the runtime's 1024-byte buffer; the
//!   runtime then aborted. Deep nesting must now just parse (levels that do
//!   not fit are not opened) and random bytes must yield ERROR nodes.
//! - Every `/` asked the lexer for its column, which rescans the line from its
//!   start: a long line with many slashes was quadratic.

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use tree_sitter::{Parser, Tree};

fn parse(source: &[u8]) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_typst::LANGUAGE.into())
        .expect("Error loading Typst parser");
    parser.parse(source, None).expect("parser returned no tree")
}

/// Parse on a worker thread and fail (instead of hanging the test run) if it
/// takes far longer than a linear-time parse should.
fn parse_within(source: Vec<u8>, secs: u64) -> Tree {
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(parse(&source));
    });
    rx.recv_timeout(Duration::from_secs(secs))
        .unwrap_or_else(|_| panic!("parse did not finish in {secs}s"))
}

fn nested(open: &[u8], close: &[u8], depth: usize) -> Vec<u8> {
    let mut source = open.repeat(depth);
    source.extend(close.repeat(depth));
    source
}

#[test]
fn deep_nesting_does_not_overflow_scanner_state() {
    for (open, close) in [
        (&b"["[..], &b"]"[..]),
        (b"#[", b"]"),
        (b"*[", b"]*"),
        (b"_[", b"]_"),
        (b"#f[", b"]"),
        (b"- [", b"]\n"),
    ] {
        let source = nested(open, close, 5_000);
        let tree = parse(&source);
        assert_eq!(tree.root_node().kind(), "source_file");
        assert_eq!(tree.root_node().end_byte(), source.len());
    }
}

#[test]
fn deep_indentation_does_not_overflow_scanner_state() {
    let mut source = Vec::new();
    for i in 0..2_000 {
        source.extend(b" ".repeat(i));
        source.extend(b"- item\n");
    }
    let tree = parse(&source);
    assert_eq!(tree.root_node().end_byte(), source.len());
}

#[test]
fn random_bytes_yield_error_nodes() {
    // xorshift: a fixed, synthetic byte stream
    let mut x: u64 = 0x9e37_79b9_7f4a_7c15;
    let source: Vec<u8> = (0..(1 << 20))
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            (x >> 32) as u8
        })
        .collect();
    let tree = parse(&source);
    assert!(tree.root_node().has_error());
    assert_eq!(tree.root_node().end_byte(), source.len());
}

#[test]
fn long_line_of_slashes_is_linear() {
    let source = b"</a>".repeat(40_000);
    let tree = parse_within(source, 20);
    assert_eq!(tree.root_node().kind(), "source_file");
}
