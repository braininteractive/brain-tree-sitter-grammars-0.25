//! Smoke test for both parsers of this crate (PHP 8.4 syntax, plus 8.0-8.3):
//! - `test/corpus_smoke/*.php` is parsed with `LANGUAGE_PHP` (pure PHP files and
//!   mixed HTML + PHP templates);
//! - `test/corpus_smoke/php_only/*.php` is parsed with `LANGUAGE_PHP_ONLY` (PHP code
//!   without the surrounding template text, as embedded by other grammars).
//!
//! Every file must parse with zero ERROR and zero MISSING nodes, the root must be a
//! `program`, and the expected node kinds must appear somewhere across the corpus.

use std::fs;
use std::path::{Path, PathBuf};

use tree_sitter::{Language, Node, Parser, Tree};

const ROOT_KIND: &str = "program";
const MIN_PHP_FILES: usize = 12;
const MIN_PHP_ONLY_FILES: usize = 3;

fn corpus_files(subdir: &str) -> Vec<PathBuf> {
    let corpus_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("test/corpus_smoke")
        .join(subdir);
    let mut paths: Vec<_> = fs::read_dir(&corpus_dir)
        .unwrap_or_else(|_| panic!("{} directory is missing", corpus_dir.display()))
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.is_file() && path.extension().is_some_and(|ext| ext == "php"))
        .collect();
    paths.sort();
    paths
}

fn new_parser(language: Language) -> Parser {
    let mut parser = Parser::new();
    parser
        .set_language(&language)
        .expect("Error loading PHP parser");
    parser
}

fn parse(parser: &mut Parser, path: &Path) -> (String, Tree) {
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

fn assert_clean(language: Language, paths: &[PathBuf]) {
    let mut parser = new_parser(language);
    for path in paths {
        let (_, tree) = parse(&mut parser, path);
        let root = tree.root_node();
        assert_eq!(
            root.kind(),
            ROOT_KIND,
            "{}: unexpected root node kind {:?}",
            path.display(),
            root.kind()
        );
        if root.has_error() {
            let at = first_problem(root)
                .map(|n| format!("{} at {}", n.kind(), n.start_position()))
                .unwrap_or_default();
            panic!("{}: tree contains ERROR/MISSING nodes ({at})", path.display());
        }
    }
}

fn collect_kinds(language: Language, paths: &[PathBuf], expected: &[&str]) -> Vec<bool> {
    let mut seen = vec![false; expected.len()];
    let mut parser = new_parser(language);
    for path in paths {
        let (_, tree) = parse(&mut parser, path);
        let mut stack = vec![tree.root_node()];
        while let Some(node) = stack.pop() {
            if let Some(i) = expected.iter().position(|k| *k == node.kind()) {
                seen[i] = true;
            }
            let mut cursor = node.walk();
            stack.extend(node.children(&mut cursor));
        }
    }
    seen
}

#[test]
fn php_smoke_corpus_parses_cleanly() {
    let paths = corpus_files("");
    assert!(
        paths.len() >= MIN_PHP_FILES,
        "expected at least {MIN_PHP_FILES} PHP corpus files, found {}",
        paths.len()
    );
    assert_clean(tree_sitter_php::LANGUAGE_PHP.into(), &paths);
}

#[test]
fn php_only_smoke_corpus_parses_cleanly() {
    let paths = corpus_files("php_only");
    assert!(
        paths.len() >= MIN_PHP_ONLY_FILES,
        "expected at least {MIN_PHP_ONLY_FILES} PHP-only corpus files, found {}",
        paths.len()
    );
    assert_clean(tree_sitter_php::LANGUAGE_PHP_ONLY.into(), &paths);
}

#[test]
fn expected_node_kinds_are_present() {
    let expected = [
        "class_declaration",
        "enum_declaration",
        "property_hook",
        "match_expression",
        "nullsafe_member_call_expression",
        "attribute",
        "arrow_function",
        "anonymous_function",
        "heredoc",
        "nowdoc",
        "text",
        "comment",
    ];
    let seen = collect_kinds(tree_sitter_php::LANGUAGE_PHP.into(), &corpus_files(""), &expected);
    for (i, kind) in expected.iter().enumerate() {
        assert!(seen[i], "no `{kind}` node found anywhere in the PHP corpus");
    }

    let expected_only = [
        "property_hook",
        "enum_declaration",
        "match_expression",
        "heredoc",
        "encapsed_string",
        "php_end_tag",
    ];
    let seen = collect_kinds(
        tree_sitter_php::LANGUAGE_PHP_ONLY.into(),
        &corpus_files("php_only"),
        &expected_only,
    );
    for (i, kind) in expected_only.iter().enumerate() {
        assert!(seen[i], "no `{kind}` node found anywhere in the PHP-only corpus");
    }
}

/// The template text around PHP code is exposed as `text` nodes whose byte ranges are
/// exact. Whitespace that directly follows `?>` (or starts the file) is an extra and
/// is not part of the `text` node; everything from the first non-space byte up to the
/// next `<?php` / `<?=` is.
#[test]
fn text_nodes_have_exact_byte_ranges() {
    let source = "<p>a</p>\n<?php echo 1; ?>\n  <b>x</b>\n<?= $y ?>tail";
    let mut parser = new_parser(tree_sitter_php::LANGUAGE_PHP.into());
    let tree = parser.parse(source, None).unwrap();
    assert!(!tree.root_node().has_error());

    let mut texts = Vec::new();
    let mut stack = vec![tree.root_node()];
    while let Some(node) = stack.pop() {
        if node.kind() == "text" {
            texts.push(&source[node.byte_range()]);
        }
        let mut cursor = node.walk();
        stack.extend(node.children(&mut cursor));
    }
    texts.sort_unstable();
    assert_eq!(texts, ["<b>x</b>\n", "<p>a</p>\n", "tail"]);
}

/// The text of an alternative-syntax block is inside the block that holds it: the text before
/// `endif` / `else` is a child of the `colon_block`, not of the `if_statement`; the text in a case
/// is a child of the `case_statement`.
#[test]
fn text_of_alternative_syntax_blocks_is_inside_the_block() {
    let source = "<?php if ($a): ?>\n<p>in</p>\n<?php else: echo 1; ?> tail <?php endif; ?>\
                  <?php switch ($x): ?><?php case 1: ?> one <?php default: ?> d <?php endswitch; ?>";
    let mut parser = new_parser(tree_sitter_php::LANGUAGE_PHP.into());
    let tree = parser.parse(source, None).unwrap();
    assert!(!tree.root_node().has_error());

    let mut checked = 0;
    let mut stack = vec![tree.root_node()];
    while let Some(node) = stack.pop() {
        let mut cursor = node.walk();
        let children: Vec<Node> = node.children(&mut cursor).collect();
        if matches!(node.kind(), "if_statement" | "else_clause" | "switch_block") {
            // No text hangs directly from the statement, except before the first `case`.
            let direct = children.iter().filter(|c| c.kind() == "text_interpolation").count();
            assert_eq!(direct, usize::from(node.kind() == "switch_block"), "{}", node.to_sexp());
            checked += 1;
        }
        if matches!(node.kind(), "colon_block" | "case_statement" | "default_statement") {
            assert!(children.iter().any(|c| c.kind() == "text_interpolation"), "{}", node.to_sexp());
            checked += 1;
        }
        stack.extend(children);
    }
    assert_eq!(checked, 7);
}
