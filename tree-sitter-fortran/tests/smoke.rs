//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) zero ERROR and zero MISSING nodes per file, and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Node, Parser};

const EXTENSIONS: &[&str] = &["f90", "F90"];

fn is_smoke_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| EXTENSIONS.contains(&ext))
}

fn smoke_files() -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.unwrap().path())
        .filter(|path| is_smoke_file(path))
        .collect();
    paths.sort();
    paths
}

fn parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_fortran::LANGUAGE.into())
        .expect("Error loading Fortran parser");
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
    let paths = smoke_files();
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
        if root.has_error() {
            let problem = first_problem(root).unwrap_or(root);
            panic!(
                "{}: {} node at {}:{}",
                path.display(),
                if problem.is_missing() { "MISSING" } else { "ERROR" },
                problem.start_position().row + 1,
                problem.start_position().column + 1
            );
        }
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let expected = [
        "module",
        "submodule",
        "program",
        "function",
        "subroutine",
        "derived_type_definition",
        "use_statement",
        "subroutine_call",
        "call_expression",
        "select_type_statement",
        "string_literal",
        "comment",
    ];
    let mut seen = vec![false; expected.len()];

    let mut parser = parser();
    for path in smoke_files() {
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
