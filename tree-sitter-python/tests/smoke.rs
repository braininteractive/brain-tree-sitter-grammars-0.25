//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) zero ERROR and zero MISSING nodes per file, with the expected root kind, and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Node, Parser};

const EXTENSION: &str = "py";
const ROOT_KIND: &str = "module";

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
        .set_language(&tree_sitter_python::LANGUAGE.into())
        .expect("Error loading Python parser");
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
        "function_definition",
        "class_definition",
        "decorated_definition",
        "call",
        "import_from_statement",
        "interpolation",
        "escape_sequence",
        "comment",
        "match_statement",
        "type_alias_statement",
        "default_type",
        "lambda",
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
