//! Regression test for the fork.13 scanner fix.
//!
//! The external scanner kept its "end of file already emitted" flag in a
//! process-wide static. Parsers running at the same time overwrote each
//! other's flag, and a parser could then emit the zero-width end token forever
//! (a hang), or produce a different tree. Every parse below must finish and
//! produce the same tree, whether the parser is reused or runs concurrently.

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use tree_sitter::Parser;

const SOURCE: &str = "# settings\napp.name=demo\napp.version = 1.2.3\nkey : value\n\
multi = first \\\n  second\nempty=\nurl=https://example.com/a?b=c\nlast.key=no newline";

fn parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_properties::LANGUAGE.into())
        .expect("Error loading properties parser");
    parser
}

#[test]
fn concurrent_and_reused_parsers_agree() {
    let expected = parser().parse(SOURCE, None).unwrap().root_node().to_sexp();
    assert!(!expected.contains("ERROR"), "{expected}");

    let (tx, rx) = mpsc::channel();
    let threads = 8;
    for _ in 0..threads {
        let tx = tx.clone();
        thread::spawn(move || {
            let mut parser = parser();
            let trees: Vec<String> = (0..200)
                .map(|_| parser.parse(SOURCE, None).unwrap().root_node().to_sexp())
                .collect();
            let _ = tx.send(trees);
        });
    }
    for _ in 0..threads {
        let trees = rx
            .recv_timeout(Duration::from_secs(60))
            .expect("a parse did not finish (scanner state shared between parsers?)");
        assert!(trees.iter().all(|t| *t == expected));
    }
}

#[test]
fn file_without_trailing_newline_ends_once() {
    let mut parser = parser();
    for source in ["", "a=b", "a=b\n", "# only a comment", "\n\n"] {
        for _ in 0..3 {
            let tree = parser.parse(source, None).unwrap();
            assert!(!tree.root_node().has_error(), "{source:?}");
            assert_eq!(tree.root_node().end_byte(), source.len());
        }
    }
}
