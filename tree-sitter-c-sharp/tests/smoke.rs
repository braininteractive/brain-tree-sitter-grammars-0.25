//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) zero ERROR and zero MISSING nodes per file (`!root.has_error()`), and
//! (b) the expected node kinds for this grammar somewhere in the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Node, Parser};

const EXTENSION: &str = "cs";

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
        .set_language(&tree_sitter_c_sharp::LANGUAGE.into())
        .expect("Error loading CSharp parser");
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
            "compilation_unit",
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
        "class_declaration",
        "method_declaration",
        "extension_declaration",
        "using_directive",
        "invocation_expression",
        "lambda_expression",
        "switch_expression",
        "list_pattern",
        "raw_string_literal",
        "interpolated_string_expression",
        "escape_sequence",
        "comment",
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

/// Every `identifier` and `implicit_parameter` is a leaf, also a contextual
/// keyword used as a name, while the same words still read as keywords.
#[test]
fn names_are_leaves() {
    let source = r#"
using alias = System.Text;
class C {
  void M(int type, string field, object with, int notnull, int scoped, int file, int required) {
    var var = 1;
    int from = 2, where = 3, select = 4, group = 5, into = 6, orderby = 7, join = 8, let = 9;
    var names = types.Select(type => type.Name);
    var ok = async;
    F(async: true, from, equals, by, on);
    var q = from c in cs where c.A orderby c.B descending select c into d select d;
    var p2 = p with { X = 1 };
    scoped ref int y = ref r;
  }
  int V { get => field; set => field = value; }
}
file class F<T> where T : notnull { required public int R { get; init; } }
"#;
    let mut parser = parser();
    let tree = parser.parse(source, None).unwrap();
    assert!(
        !tree.root_node().has_error(),
        "{}",
        tree.root_node().to_sexp()
    );

    let mut names = 0;
    let mut kinds = Vec::new();
    let mut stack = vec![tree.root_node()];
    while let Some(node) = stack.pop() {
        if node.kind() == "identifier" || node.kind() == "implicit_parameter" {
            assert_eq!(
                node.child_count(),
                0,
                "`{}` at {:?} has children",
                node.kind(),
                node.start_position()
            );
            names += 1;
        }
        kinds.push(node.kind());
        let mut cursor = node.walk();
        stack.extend(node.children(&mut cursor));
    }
    assert!(names > 50, "only {names} names");
    for kind in [
        "implicit_type",
        "query_expression",
        "with_expression",
        "scoped_type",
        "type_parameter_constraint",
    ] {
        assert!(kinds.contains(&kind), "no `{kind}` node");
    }
}
