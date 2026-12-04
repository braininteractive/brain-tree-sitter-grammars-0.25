//! Regression tests for the fork.13 robustness fix.
//!
//! The keywords that close an `else` / `elsif` / `when` block were also
//! accepted as the name of a custom tag inside that block. The resulting
//! alternative parse never failed before the end of the input, so the parser
//! kept extra versions alive and memory and time grew quadratically with the
//! number of such blocks (a few hundred if/else blocks used hundreds of MB; the
//! 50 MB bar input was killed). They are now reserved in custom tag position.

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use tree_sitter::{Node, Parser, Tree};

fn parse(source: &[u8]) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_liquid::LANGUAGE.into())
        .expect("Error loading Liquid parser");
    parser.parse(source, None).expect("parser returned no tree")
}

/// Parse on a worker thread and fail if it takes far longer than a
/// linear-time parse should.
fn parse_within(source: Vec<u8>, secs: u64) -> Tree {
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(parse(&source));
    });
    rx.recv_timeout(Duration::from_secs(secs))
        .unwrap_or_else(|_| panic!("parse did not finish in {secs}s"))
}

fn count_kind(node: Node, kind: &str) -> usize {
    let mut n = usize::from(node.kind() == kind);
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        n += count_kind(child, kind);
    }
    n
}

const BLOCKS: &[(&str, &str)] = &[
    ("{% if a %}x{% else %}y{% endif %}\n", "else_clause"),
    ("{% if a %}x{% elsif b %}y{% else %}z{% endif %}\n", "elsif_clause"),
    ("{% unless a %}x{% else %}y{% endunless %}\n", "else_clause"),
    ("{% for i in a %}x{% else %}y{% endfor %}\n", "else_clause"),
    ("{% case a %}{% when 1 %}x{% when 2 %}y{% else %}z{% endcase %}\n", "when_clause"),
];

#[test]
fn many_branch_blocks_parse_in_linear_time() {
    for (block, clause) in BLOCKS {
        let n = 3_000;
        let tree = parse_within(block.repeat(n).into_bytes(), 30);
        let root = tree.root_node();
        assert!(!root.has_error(), "{block:?}");
        assert!(count_kind(root, clause) >= n, "{block:?}");
        assert_eq!(count_kind(root, "custom_unpaired_statement"), 0, "{block:?}");
    }
}

#[test]
fn closing_keywords_do_not_become_custom_tags() {
    let source = "{% if a %}{% else %}{% mytag x %}{% endif %}{% liquid\n  if a\n    echo b\n  else\n    echo c\n  endif\n%}";
    let tree = parse(source.as_bytes());
    let root = tree.root_node();
    assert!(!root.has_error(), "{}", root.to_sexp());
    assert_eq!(count_kind(root, "if_statement"), 2);
    assert_eq!(count_kind(root, "else_clause"), 2);
    assert_eq!(count_kind(root, "custom_unpaired_statement"), 1);
}
