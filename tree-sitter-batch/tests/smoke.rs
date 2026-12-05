//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) no ERROR or MISSING node in any file, and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::PathBuf;

use tree_sitter::{Node, Parser};

fn count_nodes(node: Node, total: &mut usize, errors: &mut usize) {
    *total += 1;
    if node.is_error() || node.is_missing() {
        *errors += 1;
    }
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        count_nodes(child, total, errors);
    }
}

fn corpus_paths() -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.expect("readable directory entry").path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "bat" || ext == "cmd"))
        .collect();
    paths.sort();
    paths
}

fn make_parser() -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_cmd::LANGUAGE.into())
        .expect("Error loading cmd parser");
    parser
}

#[test]
fn smoke_corpus_parses_cleanly() {
    let paths = corpus_paths();
    assert!(paths.len() >= 12, "expected at least 12 corpus files, found {}", paths.len());

    let mut parser = make_parser();
    for path in &paths {
        let source = fs::read(path).expect("readable smoke file");
        let tree = parser
            .parse(&source, None)
            .unwrap_or_else(|| panic!("parser returned no tree for {}", path.display()));

        let root = tree.root_node();
        assert_eq!(root.kind(), "program", "{}: unexpected root node kind", path.display());

        let (mut total, mut errors) = (0usize, 0usize);
        count_nodes(root, &mut total, &mut errors);
        assert_eq!(errors, 0, "{}: {errors} ERROR/MISSING nodes of {total}", path.display());
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let expected = [
        "command",
        "set_statement",
        "if_statement",
        "for_statement",
        "for_option",
        "goto_statement",
        "call_statement",
        "label",
        "block",
        "variable",
        "delayed_variable",
        "parameter_tilde",
        "loop_variable",
        "redirect_file",
        "pipeline",
        "and_list",
        "or_list",
        "escape_sequence",
        "rem_comment",
        "colon_comment",
        "quiet_statement",
        "foreign_code",
    ];
    let mut seen = std::collections::HashSet::new();

    let mut parser = make_parser();
    for path in corpus_paths() {
        let source = fs::read(&path).expect("readable smoke file");
        let tree = parser.parse(&source, None).expect("parser returned no tree");
        let mut stack = vec![tree.root_node()];
        while let Some(node) = stack.pop() {
            seen.insert(node.kind());
            let mut cursor = node.walk();
            stack.extend(node.children(&mut cursor));
        }
    }

    for kind in expected {
        assert!(seen.contains(kind), "no `{kind}` node found in the smoke corpus");
    }
}
