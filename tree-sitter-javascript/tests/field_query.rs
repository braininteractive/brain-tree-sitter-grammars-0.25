//! Fork change (fork.24): a field put on each child of a repeat, so a query on it matches every
//! child. With the field on the hidden repeat, runtimes before tree-sitter#6042 matched only the first.

use tree_sitter::{Language, Parser, Query, QueryCursor, StreamingIterator};

fn captures(language: Language, source: &str, query: &str) -> usize {
    let mut parser = Parser::new();
    parser.set_language(&language).expect("Error loading parser");
    let tree = parser.parse(source, None).expect("parse");
    assert!(!tree.root_node().has_error(), "unexpected error in: {source}");
    let query = Query::new(&language, query).expect("query");
    let mut cursor = QueryCursor::new();
    let mut matches = cursor.matches(&query, tree.root_node(), source.as_bytes());
    let mut count = 0;
    while let Some(m) = matches.next() {
        count += m.captures.len();
    }
    count
}

#[test]
fn field_query_switch_case_body() {
    assert_eq!(
        captures(tree_sitter_javascript::LANGUAGE.into(), r#"switch (x) { case 1: a(); b(); c(); default: d(); e(); }"#, r#"(switch_case body: (_) @b)"#),
        3
    );
}

#[test]
fn field_query_switch_default_body() {
    assert_eq!(
        captures(tree_sitter_javascript::LANGUAGE.into(), r#"switch (x) { case 1: a(); default: d(); e(); }"#, r#"(switch_default body: (_) @b)"#),
        2
    );
}
