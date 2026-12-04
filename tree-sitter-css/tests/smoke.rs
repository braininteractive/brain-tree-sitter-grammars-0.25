//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) zero ERROR and zero MISSING nodes per file (`!root.has_error()`), and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Node, Parser};

const EXTENSIONS: &[&str] = &["css"];

fn corpus_files() -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.unwrap().path())
        .filter(|path| {
            path.extension()
                .is_some_and(|ext| EXTENSIONS.iter().any(|e| ext == *e))
        })
        .collect();
    paths.sort();
    paths
}

fn parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_css::LANGUAGE.into())
        .expect("Error loading CSS parser");
    parser
}

/// The innermost visible node containing the first ERROR/MISSING node (a MISSING hidden token
/// is not visible itself, so its visible parent is reported).
fn first_problem(node: Node) -> Node {
    if node.is_error() || node.is_missing() {
        return node;
    }
    let mut cursor = node.walk();
    let children: Vec<_> = node.children(&mut cursor).collect();
    match children.into_iter().find(|child| child.has_error()) {
        Some(child) => first_problem(child),
        None => node,
    }
}

fn display(path: &Path) -> String {
    path.file_name().unwrap().to_string_lossy().into_owned()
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
            .unwrap_or_else(|| panic!("parser returned no tree for {}", display(path)));

        let root = tree.root_node();
        assert_eq!(
            root.kind(),
            "stylesheet",
            "{}: unexpected root node kind {:?}",
            display(path),
            root.kind()
        );
        if root.has_error() {
            let bad = first_problem(root);
            panic!(
                "{}: parse contains ERROR/MISSING nodes, first at {}:{} ({})",
                display(path),
                bad.start_position().row + 1,
                bad.start_position().column + 1,
                bad.to_sexp()
            );
        }
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let mut parser = parser();
    let expected = [
        "rule_set",
        "declaration",
        "nesting_selector",
        "media_statement",
        "container_statement",
        "supports_statement",
        "function_statement",
        "import_statement",
        "function_query",
        "call_expression",
        "comment",
        "escape_sequence",
    ];
    let mut seen = vec![false; expected.len()];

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
