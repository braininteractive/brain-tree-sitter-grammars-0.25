//! Smoke test: parse every file in `test/corpus_smoke/` (ES2025 + JSX) and require
//! (a) zero ERROR and zero MISSING nodes per file, and
//! (b) the expected node kinds somewhere across the corpus.

use std::fs;
use std::path::PathBuf;

use tree_sitter::{Node, Parser};

const EXTENSIONS: &[&str] = &["js", "mjs", "cjs", "jsx"];

fn corpus_files() -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.unwrap().path())
        .filter(|path| {
            path.extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| EXTENSIONS.contains(&ext))
        })
        .collect();
    paths.sort();
    paths
}

fn parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_javascript::LANGUAGE.into())
        .expect("Error loading JavaScript parser");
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
            "program",
            "{}: unexpected root node kind {:?}",
            path.display(),
            root.kind()
        );
        if root.has_error() {
            let problem = first_problem(root).unwrap_or(root);
            panic!(
                "{}: parse tree contains ERROR/MISSING nodes (first: {} at {:?})",
                path.display(),
                problem.kind(),
                problem.start_position()
            );
        }
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let expected = [
        "function_declaration",
        "class_declaration",
        "method_definition",
        "field_definition",
        "call_expression",
        "import_statement",
        "export_statement",
        "template_substitution",
        "string_fragment",
        "escape_sequence",
        "comment",
        "jsx_element",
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
