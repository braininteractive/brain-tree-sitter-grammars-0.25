//! Hostile-input regressions for the external scanner.
//!
//! `serialize` wrote the indentation stack two bytes at a time while fewer
//! than 1,024 bytes were written. With an odd number of bytes before the
//! stack (one open string delimiter: 1 + 1 + 1), the last entry ran one byte
//! past the runtime's 1,024-byte buffer (the runtime aborts on its length
//! assertion; memory corruption without assertions).

use tree_sitter::{Parser, Tree};

fn parse(source: &[u8]) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_python::LANGUAGE.into())
        .expect("Error loading Python parser");
    parser.parse(source, None).expect("parser returned no tree")
}

/// `levels` nested `if` blocks, one column deeper each, with a string
/// literal in the innermost block (the open string adds one delimiter to the
/// serialized state).
fn nested_blocks_with_string(levels: usize) -> Vec<u8> {
    let mut source = Vec::new();
    for i in 0..levels {
        source.extend_from_slice(" ".repeat(i).as_bytes());
        source.extend_from_slice(b"if x:\n");
    }
    source.extend_from_slice(" ".repeat(levels).as_bytes());
    source.extend_from_slice(b"s = \"abc\"\n");
    source.extend_from_slice(b"y = 1\n");
    source
}

#[test]
fn deep_indentation_with_an_open_string_stays_in_the_serialization_buffer() {
    for levels in [511, 512, 600, 2000] {
        let source = nested_blocks_with_string(levels);
        let tree = parse(&source);
        assert_eq!(
            tree.root_node().end_byte(),
            source.len(),
            "{levels} levels: the tree stops early"
        );
    }
}

#[test]
fn nesting_that_fits_the_buffer_parses_cleanly() {
    let source = nested_blocks_with_string(400);
    let tree = parse(&source);
    assert!(
        !tree.root_node().has_error(),
        "400 nested blocks must parse cleanly"
    );
}
