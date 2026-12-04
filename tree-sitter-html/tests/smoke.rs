//! Smoke test: parse every file in `test/corpus_smoke/` and require
//! (a) zero ERROR and zero MISSING nodes per file (`!root.has_error()`),
//! (b) the expected node kinds for this grammar somewhere in the corpus, and
//! (c) `queries/injections.scm` to map every `<script>`/`<style>` body, with its exact
//!     byte range, to the right language.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Node, Parser, Query, QueryCursor, StreamingIterator};

const EXTENSIONS: &[&str] = &["html"];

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
        .set_language(&tree_sitter_html::LANGUAGE.into())
        .expect("Error loading HTML parser");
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

fn first_erroneous_end_tag(node: Node) -> Option<Node> {
    if node.kind() == "erroneous_end_tag" {
        return Some(node);
    }
    let mut cursor = node.walk();
    let children: Vec<_> = node.children(&mut cursor).collect();
    children.into_iter().find_map(first_erroneous_end_tag)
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
            "document",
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
        // The smoke set is valid HTML, so it must not produce `erroneous_end_tag` either.
        if let Some(bad) = first_erroneous_end_tag(root) {
            panic!(
                "{}: unexpected erroneous_end_tag at {}:{}",
                display(path),
                bad.start_position().row + 1,
                bad.start_position().column + 1
            );
        }
    }
}

#[test]
fn expected_node_kinds_are_present() {
    let mut parser = parser();
    let expected = [
        "doctype",
        "element",
        "end_tag",
        "self_closing_tag",
        "attribute",
        "quoted_attribute_value",
        "entity",
        "text",
        "comment",
        "script_element",
        "style_element",
        "raw_text",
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

/// Runs `injections.scm` and returns `(language, content)` pairs in document order.
fn injections(source: &str) -> Vec<(String, String)> {
    let language = tree_sitter_html::LANGUAGE.into();
    let query = Query::new(&language, tree_sitter_html::INJECTIONS_QUERY).unwrap();
    let content_index = query.capture_index_for_name("injection.content").unwrap();
    let tree = parser().parse(source, None).unwrap();

    let mut found = Vec::new();
    let mut cursor = QueryCursor::new();
    let mut matches = cursor.matches(&query, tree.root_node(), source.as_bytes());
    while let Some(m) = matches.next() {
        let lang = query
            .property_settings(m.pattern_index)
            .iter()
            .find(|p| &*p.key == "injection.language")
            .and_then(|p| p.value.as_deref())
            .unwrap()
            .to_string();
        for capture in m.captures.iter().filter(|c| c.index == content_index) {
            let range = capture.node.byte_range();
            found.push((range.start, lang.clone(), source[range].to_string()));
        }
    }
    found.sort();
    found.into_iter().map(|(_, l, c)| (l, c)).collect()
}

#[test]
fn injections_cover_script_and_style_bodies() {
    let source = r#"<script>classic()</script>
<script type="module">import x from "y";</script>
<script type=text/javascript>a()</script>
<script type="">empty()</script>
<script type="importmap">{"imports": {}}</script>
<script type="application/ld+json">{"@type": "Thing"}</script>
<script type="application/json" id="data">{"a": 1}</script>
<script type="speculationrules">{"prerender": []}</script>
<script type="text/template"><div>{{x}}</div></script>
<script data-type="json" async>c()</script>
<style>a { color: red; }</style>
"#;
    let expected = [
        ("javascript", "classic()"),
        ("javascript", r#"import x from "y";"#),
        ("javascript", "a()"),
        ("javascript", "empty()"),
        ("json", r#"{"imports": {}}"#),
        ("json", r#"{"@type": "Thing"}"#),
        ("json", r#"{"a": 1}"#),
        ("json", r#"{"prerender": []}"#),
        ("javascript", "c()"),
        ("css", "a { color: red; }"),
    ];
    let found = injections(source);
    let found: Vec<(&str, &str)> = found.iter().map(|(l, c)| (l.as_str(), c.as_str())).collect();
    assert_eq!(found, expected);
}
