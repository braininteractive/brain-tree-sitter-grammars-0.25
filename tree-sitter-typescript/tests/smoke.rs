//! Smoke test: parse every file in `test/corpus_smoke/` (TypeScript 5.9) with the
//! matching parser (`.ts`/`.d.ts` -> TypeScript, `.tsx` -> TSX) and require
//! (a) zero ERROR and zero MISSING nodes per file, and
//! (b) the expected node kinds somewhere across the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Language, Node, Parser};

fn corpus_files() -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .expect("test/corpus_smoke directory is missing")
        .map(|entry| entry.unwrap().path())
        .filter(|path| language_for(path).is_some())
        .collect();
    paths.sort();
    paths
}

fn language_for(path: &Path) -> Option<Language> {
    match path.extension()?.to_str()? {
        "ts" | "mts" | "cts" => Some(tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into()),
        "tsx" => Some(tree_sitter_typescript::LANGUAGE_TSX.into()),
        _ => None,
    }
}

fn parse(parser: &mut Parser, path: &Path) -> (String, tree_sitter::Tree) {
    parser
        .set_language(&language_for(path).unwrap())
        .expect("Error loading TypeScript/TSX parser");
    let source = fs::read_to_string(path).unwrap();
    let tree = parser
        .parse(&source, None)
        .unwrap_or_else(|| panic!("parser returned no tree for {}", path.display()));
    (source, tree)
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
    let tsx = paths
        .iter()
        .filter(|p| p.extension().is_some_and(|e| e == "tsx"))
        .count();
    let ts = paths.len() - tsx;
    assert!(ts >= 12, "expected at least 12 .ts corpus files, found {ts}");
    assert!(tsx >= 12, "expected at least 12 .tsx corpus files, found {tsx}");

    let mut parser = Parser::new();
    for path in &paths {
        let (_, tree) = parse(&mut parser, path);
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
        "interface_declaration",
        "type_alias_declaration",
        "class_declaration",
        "function_declaration",
        "call_expression",
        "import_statement",
        "export_statement",
        "generic_type",
        "satisfies_expression",
        "using_declaration",
        "template_substitution",
        "comment",
        "jsx_element",
    ];
    let mut seen = vec![false; expected.len()];

    let mut parser = Parser::new();
    for path in corpus_files() {
        let (_, tree) = parse(&mut parser, &path);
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
