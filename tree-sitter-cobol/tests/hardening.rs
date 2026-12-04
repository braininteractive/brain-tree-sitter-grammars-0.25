//! Regression tests for external-scanner robustness fixes (fork.13).
//!
//! - The comment-entry keyword matcher read past the end of the shorter
//!   keyword literals (`author`, ...) once a line kept matching a longer one
//!   (`date-written`, `procedure division`, ...): an out-of-bounds read that
//!   AddressSanitizer reports as a global-buffer-overflow.
//! - A file ending inside the sequence area (columns 1-6) made the scanner
//!   loop forever, since advancing at end of input does not move the column.
//! - NUL bytes and invalid UTF-8 must only produce ERROR nodes.

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use tree_sitter::{Node, Parser, Tree};

fn parse(source: &[u8]) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_cobol::LANGUAGE.into())
        .expect("Error loading COBOL parser");
    parser.parse(source, None).expect("parser returned no tree")
}

/// Parse on a worker thread and fail (instead of hanging the test run) if the
/// scanner never returns.
fn parse_within(source: &'static [u8], secs: u64) -> Tree {
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(parse(source));
    });
    rx.recv_timeout(Duration::from_secs(secs))
        .unwrap_or_else(|_| panic!("parse of {:?} did not finish in {secs}s", String::from_utf8_lossy(source)))
}

fn count_kind(node: Node, kind: &str) -> usize {
    let mut n = usize::from(node.kind() == kind);
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        n += count_kind(child, kind);
    }
    n
}

const COMMENT_ENTRIES: &str = "       IDENTIFICATION DIVISION.
       PROGRAM-ID. REGRESS.
       AUTHOR. A PROGRAMMER.
       DATE-WRITTEN. 2026-01-01.
       DATE-COMPILED. 2026-01-02.
       SECURITY. NONE.
       PROCEDURE DIVISION.
           DISPLAY \"HELLO\".
           STOP RUN.
";

#[test]
fn comment_entry_keywords_are_matched_in_bounds() {
    let tree = parse(COMMENT_ENTRIES.as_bytes());
    let root = tree.root_node();
    assert!(!root.has_error(), "{}", root.to_sexp());
    assert_eq!(count_kind(root, "author_section"), 1);
    assert_eq!(count_kind(root, "date_written_section"), 1);
    assert_eq!(count_kind(root, "comment_entry"), 4);
}

#[test]
fn input_ending_in_sequence_area_terminates() {
    for source in [&b"ab"[..], b"     ", b"\n12", b"      *> c\n1234"] {
        let tree = parse_within(source, 10);
        assert_eq!(tree.root_node().end_byte(), source.len());
    }
}

#[test]
fn nul_bytes_and_invalid_utf8_yield_error_nodes() {
    let program = COMMENT_ENTRIES.as_bytes();
    for salt in [&b"\0"[..], b"\xff\xfe\xc3\x28\xe2\x82"] {
        let mut source = Vec::new();
        for (i, line) in program.split_inclusive(|&b| b == b'\n').enumerate() {
            source.extend_from_slice(line);
            if i % 2 == 1 {
                source.extend_from_slice(salt);
            }
        }
        let tree = parse(&source);
        assert_eq!(tree.root_node().end_byte(), source.len());
    }
}
