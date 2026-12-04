//! Smoke test: parse every file in `test/corpus_smoke/` (Rust 2024 edition, stable
//! features) and require
//! (a) zero ERROR and zero MISSING nodes per file, with the expected root kind, and
//! (b) the expected node kinds somewhere across the corpus.

use std::fs;
use std::path::PathBuf;

use tree_sitter::{Node, Parser, Tree};

const EXTENSION: &str = "rs";
const ROOT_KIND: &str = "source_file";
const MIN_FILES: usize = 12;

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

fn parse(parser: &mut Parser, path: &PathBuf) -> Tree {
    let source = fs::read_to_string(path).unwrap();
    parser
        .parse(&source, None)
        .unwrap_or_else(|| panic!("parser returned no tree for {}", path.display()))
}

fn new_parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_rust::LANGUAGE.into())
        .expect("Error loading Rust parser");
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

#[test]
fn smoke_corpus_parses_cleanly() {
    let paths = corpus_files();
    assert!(
        paths.len() >= MIN_FILES,
        "expected at least {MIN_FILES} corpus files, found {}",
        paths.len()
    );

    let mut parser = new_parser();
    for path in &paths {
        let tree = parse(&mut parser, path);
        let root = tree.root_node();
        assert_eq!(
            root.kind(),
            ROOT_KIND,
            "{}: unexpected root node kind {:?}",
            path.display(),
            root.kind()
        );
        if root.has_error() {
            let at = first_problem(root)
                .map(|n| format!("{} at {}", n.kind(), n.start_position()))
                .unwrap_or_default();
            panic!("{}: tree contains ERROR/MISSING nodes ({at})", path.display());
        }
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let expected = [
        "function_item",
        "impl_item",
        "trait_item",
        "macro_definition",
        "macro_invocation",
        "closure_expression",
        "let_chain",
        "use_bounds",
        "foreign_mod_item",
        "raw_string_literal",
        "escape_sequence",
        "line_comment",
    ];
    let mut seen = vec![false; expected.len()];

    let mut parser = new_parser();
    for path in corpus_files() {
        let tree = parse(&mut parser, &path);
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
