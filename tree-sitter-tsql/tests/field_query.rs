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
fn field_query_try_catch_blocks() {
    assert_eq!(
        captures(tree_sitter_tsql::LANGUAGE.into(), r#"BEGIN TRY SELECT 1; SELECT 2; SELECT 3; END TRY BEGIN CATCH SELECT 4; SELECT 5; END CATCH
"#, r#"(try_catch_statement try_block: (_) @t)"#),
        3
    );
}

#[test]
fn field_query_catch_block() {
    assert_eq!(
        captures(tree_sitter_tsql::LANGUAGE.into(), r#"BEGIN TRY SELECT 1; SELECT 2; SELECT 3; END TRY BEGIN CATCH SELECT 4; SELECT 5; END CATCH
"#, r#"(try_catch_statement catch_block: (_) @t)"#),
        2
    );
}
