//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) zero ERROR and zero MISSING nodes per file (`!root.has_error()`), and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Node, Parser};

const EXTENSIONS: &[&str] = &["sh", "zsh"];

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
        .set_language(&tree_sitter_zsh::LANGUAGE.into())
        .expect("Error loading Zsh parser");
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
            "program",
            "{}: unexpected root node kind {:?}",
            display(path),
            root.kind()
        );
        if root.has_error() {
            let bad = first_problem(root).unwrap_or(root);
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
        "function_definition",
        "command",
        "variable_assignment",
        "declaration_command",
        "case_item",
        "heredoc_body",
        "expansion",
        "command_substitution",
        "process_substitution",
        "ansi_c_string",
        "coproc_statement",
        "comment",
        "expansion_flags",
        "subscript_flags",
        "modifier",
        "glob_qualifiers",
        "glob_flags",
        "anonymous_function",
        "always_statement",
        "repeat_statement",
        "brace_expression",
        "call_expression",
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
