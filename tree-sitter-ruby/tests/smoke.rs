//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) zero ERROR and zero MISSING nodes per file, with the expected root kind, and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Node, Parser};

const EXTENSION: &str = "rb";
const ROOT_KIND: &str = "program";

fn corpus_files() -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.extension().is_some_and(|ext| ext == EXTENSION))
        .collect();
    paths.sort();
    paths
}

fn parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_ruby::LANGUAGE.into())
        .expect("Error loading Ruby parser");
    parser
}

fn first_problem(node: Node) -> Option<Node> {
    if node.is_error() || node.is_missing() {
        return Some(node);
    }
    let mut cursor = node.walk();
    let children: Vec<_> = node.children(&mut cursor).collect();
    children.into_iter().find_map(first_problem)
}

fn describe(path: &Path, node: Node) -> String {
    let pos = node.start_position();
    format!(
        "{}:{}:{}: {} node `{}`",
        path.display(),
        pos.row + 1,
        pos.column + 1,
        if node.is_missing() { "MISSING" } else { "ERROR" },
        node.kind()
    )
}

#[test]
fn smoke_corpus_parses_cleanly() {
    let paths = corpus_files();
    assert!(
        paths.len() >= 12,
        "expected at least 12 corpus files, found {}",
        paths.len()
    );

    let mut parser = parser();
    for path in &paths {
        let source = fs::read_to_string(path).unwrap();
        let tree = parser
            .parse(&source, None)
            .unwrap_or_else(|| panic!("parser returned no tree for {}", path.display()));

        let root = tree.root_node();
        assert_eq!(
            root.kind(),
            ROOT_KIND,
            "{}: unexpected root node kind {:?}",
            path.display(),
            root.kind()
        );
        if root.has_error() {
            let detail = first_problem(root)
                .map(|node| describe(path, node))
                .unwrap_or_else(|| format!("{}: tree has errors", path.display()));
            panic!("{detail}");
        }
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let expected = [
        "method",
        "class",
        "module",
        "call",
        "heredoc_body",
        "interpolation",
        "escape_sequence",
        "comment",
        "case_match",
        "find_pattern",
        "lambda",
        "uninterpreted",
    ];
    let mut seen = vec![false; expected.len()];

    let mut parser = parser();
    for path in corpus_files() {
        let source = fs::read_to_string(&path).unwrap();
        let tree = parser.parse(&source, None).unwrap();

        let mut stack = vec![tree.root_node()];
        while let Some(node) = stack.pop() {
            if let Some(i) = expected.iter().position(|k| *k == node.kind()) {
                seen[i] = true;
            }
            let mut cursor = node.walk();
            stack.extend(node.children(&mut cursor));
        }
    }

    for (i, kind) in expected.iter().enumerate() {
        assert!(seen[i], "no `{kind}` node found anywhere in the corpus");
    }
}

/// The end word of a heredoc on the last line of the file, without a line break, is the
/// `heredoc_end` (the corpus format does not show node ranges).
#[test]
fn heredoc_end_word_on_the_last_line() {
    let source = "text = <<~EOS\n  body\nEOS";
    let tree = parser().parse(source, None).unwrap();
    let body = tree.root_node().child(1).expect("no heredoc body");
    assert_eq!(body.kind(), "heredoc_body");
    let end = body.child(body.child_count() - 1).unwrap();
    assert_eq!(end.kind(), "heredoc_end");
    assert_eq!(end.utf8_text(source.as_bytes()).unwrap(), "EOS");
}

/// Heredocs with an empty end word (`<<""`): a line that starts with an interpolation, and an
/// indented end line (`<<~""`). The parse finishes (an empty `heredoc_content` used to be taken
/// again and again), no `heredoc_content` is empty, and the last statement follows the body.
#[test]
fn heredoc_empty_end_word() {
    let source = "a = <<\"\"\n#{x}\nb\n\nc = <<~\"\"\n  #{y}\n  \nputs c\n";
    let (sender, receiver) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        sender.send(parser().parse(source, None).unwrap()).unwrap();
    });
    let tree = receiver
        .recv_timeout(std::time::Duration::from_secs(10))
        .expect("the parse did not finish");
    let root = tree.root_node();
    assert!(!root.has_error(), "{}", root.to_sexp());
    let mut stack = vec![root];
    while let Some(node) = stack.pop() {
        if node.kind() == "heredoc_content" {
            assert!(node.end_byte() > node.start_byte(), "empty content at {node:?}");
        }
        let mut cursor = node.walk();
        stack.extend(node.children(&mut cursor));
    }
    let last = root.child(root.child_count() - 1).unwrap();
    assert_eq!(last.utf8_text(source.as_bytes()).unwrap(), "puts c");
}
