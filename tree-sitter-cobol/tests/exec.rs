//! An embedded EXEC block (`EXEC SQL ... END-EXEC`) is an `exec_statement` whose
//! `exec_text` children are its lines of the other language, each from its first
//! character to END-EXEC, the end of the line or column 72 (fork.15). Commas and
//! semicolons stay in the text, END-EXEC inside quotes does not end the block, and
//! comment lines inside it stay comments.

use tree_sitter::{Node, Parser, Tree};

fn texts<'a>(node: Node, kind: &str, source: &'a str, out: &mut Vec<&'a str>) {
    if node.kind() == kind {
        out.push(&source[node.byte_range()]);
    }
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        texts(child, kind, source, out);
    }
}

fn parse(source: &str) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_cobol::LANGUAGE.into())
        .expect("Error loading COBOL parser");
    let tree = parser.parse(source, None).expect("parser returned no tree");
    assert!(!tree.root_node().has_error(), "{}", tree.root_node().to_sexp());
    tree
}

const PROGRAM: &str = "000100 IDENTIFICATION DIVISION.
000200 PROGRAM-ID. ORDERS.
000300 DATA DIVISION.
000400 WORKING-STORAGE SECTION.
000500     EXEC SQL INCLUDE SQLCA END-EXEC.
000600 01  WS-ID               PIC 9(9).
000700     EXEC SQL DECLARE C1 CURSOR FOR
000800          SELECT ID, NAME FROM ORDERS
000900           WHERE STATUS = 'END-EXEC'                              IDENTAREA
001000     END-EXEC.
001100 PROCEDURE DIVISION.
001200     EXEC CICS RETURN TRANSID('ORD1')
001300*    a comment line inside the block
001400               COMMAREA(WS-ID) END-EXEC
001500     GOBACK.
";

#[test]
fn exec_text_spans_each_line_of_the_block() {
    let tree = parse(PROGRAM);
    let mut found = Vec::new();
    texts(tree.root_node(), "exec_text", PROGRAM, &mut found);
    assert_eq!(
        found,
        [
            "INCLUDE SQLCA",
            "DECLARE C1 CURSOR FOR",
            "SELECT ID, NAME FROM ORDERS",
            "WHERE STATUS = 'END-EXEC'",
            "RETURN TRANSID('ORD1')",
            "COMMAREA(WS-ID)",
        ]
    );
    let mut comments = Vec::new();
    texts(tree.root_node(), "comment", PROGRAM, &mut comments);
    assert_eq!(comments, ["*    a comment line inside the block"]);
}

#[test]
fn continued_literal_spans_its_lines() {
    let source = "000100 IDENTIFICATION DIVISION.
000200 PROGRAM-ID. LIT.
000300 DATA DIVISION.
000400 WORKING-STORAGE SECTION.
000500 01  GREETING PIC X(60) VALUE 'A GREETING THAT DOES NOT FIT ON
000600-    'E LINE'.
000700 PROCEDURE DIVISION.
000800     STOP RUN.
";
    let tree = parse(source);
    let mut found = Vec::new();
    texts(tree.root_node(), "string", source, &mut found);
    assert_eq!(
        found,
        ["'A GREETING THAT DOES NOT FIT ON\n000600-    'E LINE'"]
    );
}
