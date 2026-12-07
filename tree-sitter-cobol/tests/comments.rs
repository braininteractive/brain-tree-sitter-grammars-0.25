//! A comment line (`*` or `/` in the indicator area, column 7) is a `comment`
//! node spanning its text, from the indicator to column 72, and a line of a
//! comment entry (`AUTHOR.`, `SECURITY.`, ...) a `comment_entry` node spanning
//! its text (fork.15: the text was skipped and the nodes were empty, at the end
//! of the line). Columns 73-80 (the identification area), trailing blanks of a
//! comment entry and a CRLF line end stay outside them.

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
000200 PROGRAM-ID. A.
000300* a comment line
000400/ page eject
000500* a comment reaching column 72 ...................................IDENTAREA
000600 PROCEDURE DIVISION.
000700* comment ending in CRLF\r
000800     STOP RUN.
";

#[test]
fn comment_lines_span_their_text() {
    let tree = parse(PROGRAM);
    let mut found = Vec::new();
    texts(tree.root_node(), "comment", PROGRAM, &mut found);
    assert_eq!(
        found,
        [
            "* a comment line",
            "/ page eject",
            "* a comment reaching column 72 ...................................",
            "* comment ending in CRLF",
        ]
    );
}

const COMMENT_ENTRIES: &str = "000100 IDENTIFICATION DIVISION.
000200 PROGRAM-ID. B.
000300 AUTHOR. A PROGRAMMER.
000400 INSTALLATION. HEAD OFFICE,     \r
000500     DATA CENTRE.                                                 IDENTAREA
000600 PROCEDURE DIVISION.
000700     STOP RUN.
";

#[test]
fn comment_entries_span_their_text() {
    let tree = parse(COMMENT_ENTRIES);
    let mut found = Vec::new();
    texts(tree.root_node(), "comment_entry", COMMENT_ENTRIES, &mut found);
    assert_eq!(found, ["A PROGRAMMER.", "HEAD OFFICE,", "DATA CENTRE."]);
}
