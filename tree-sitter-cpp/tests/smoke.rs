//! Smoke test: parse every file in `test/corpus_smoke/` (synthetic C++23 sources) and require
//! (a) zero ERROR and zero MISSING nodes per file, and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::PathBuf;

use tree_sitter::{Node, Parser};

fn first_error(node: Node) -> Option<Node> {
    if node.is_error() || node.is_missing() {
        return Some(node);
    }
    if !node.has_error() {
        return None;
    }
    let mut cursor = node.walk();
    let children: Vec<_> = node.children(&mut cursor).collect();
    children.into_iter().find_map(first_error)
}

fn corpus_files() -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.unwrap().path())
        .filter(|path| {
            path.extension()
                .is_some_and(|ext| ext == "cpp" || ext == "cppm" || ext == "hpp")
        })
        .collect();
    paths.sort();
    paths
}

fn parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_cpp::LANGUAGE.into())
        .expect("Error loading C++ parser");
    parser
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
            "translation_unit",
            "{}: unexpected root node kind {:?}",
            path.display(),
            root.kind()
        );
        if let Some(bad) = first_error(root) {
            panic!(
                "{}: {} node at {}:{} ({:?})",
                path.display(),
                if bad.is_missing() { "MISSING" } else { "ERROR" },
                bad.start_position().row + 1,
                bad.start_position().column + 1,
                bad.kind()
            );
        }
        assert!(!root.has_error(), "{}: tree has errors", path.display());
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let expected = [
        "function_definition",
        "class_specifier",
        "template_declaration",
        "concept_definition",
        "requires_clause",
        "lambda_expression",
        "co_yield_statement",
        "module_declaration",
        "import_declaration",
        "raw_string_literal",
        "user_defined_literal",
        "comment",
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
