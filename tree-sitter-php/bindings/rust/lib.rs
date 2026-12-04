//! This crate provides PHP language support for the [tree-sitter][] parsing library.
//!
//! Typically, you will use the [LANGUAGE_PHP][] constant to add this language to a
//! tree-sitter [Parser][], and then use the parser to parse some code:
//!
//! ```
//! use tree_sitter::Parser;
//!
//! let code = r#"
//! <ul>
//! <?php foreach ($items as $item): ?>
//!   <li><?= htmlspecialchars($item) ?></li>
//! <?php endforeach; ?>
//! </ul>
//! <?php
//! final class User {
//!     public private(set) string $name { set => trim($value); }
//! }
//! echo new User()->name;
//! "#;
//! let mut parser = Parser::new();
//! let language = tree_sitter_php::LANGUAGE_PHP;
//! parser
//!     .set_language(&language.into())
//!     .expect("Error loading PHP parser");
//! let tree = parser.parse(code, None).unwrap();
//! assert!(!tree.root_node().has_error());
//! ```
//!
//! [Parser]: https://docs.rs/tree-sitter/*/tree_sitter/struct.Parser.html
//! [tree-sitter]: https://tree-sitter.github.io/

use tree_sitter_language::LanguageFn;

extern "C" {
    fn tree_sitter_php() -> *const ();
    fn tree_sitter_php_only() -> *const ();
}

/// The tree-sitter [`LanguageFn`] for PHP.
///
/// [LanguageFn]: https://docs.rs/tree-sitter-language/*/tree_sitter_language/struct.LanguageFn.html
pub const LANGUAGE_PHP: LanguageFn = unsafe { LanguageFn::from_raw(tree_sitter_php) };

/// The tree-sitter [`LanguageFn`] for PHP-Only.
///
/// [LanguageFn]: https://docs.rs/tree-sitter-language/*/tree_sitter_language/struct.LanguageFn.html
pub const LANGUAGE_PHP_ONLY: LanguageFn = unsafe { LanguageFn::from_raw(tree_sitter_php_only) };

/// The content of the [`node-types.json`][] file for this grammar.
///
/// [`node-types.json`]: https://tree-sitter.github.io/tree-sitter/using-parsers#static-node-types
pub const PHP_NODE_TYPES: &str = include_str!("../../php/src/node-types.json");
/// The content of the [`node-types.json`][] file for the PHP-Only grammar.
///
/// [`node-types.json`]: https://tree-sitter.github.io/tree-sitter/using-parsers#static-node-types
pub const PHP_ONLY_NODE_TYPES: &str = include_str!("../../php_only/src/node-types.json");

/// The syntax highlighting query for PHP.
pub const HIGHLIGHTS_QUERY: &str = include_str!("../../queries/highlights.scm");

/// The injection query for PHP.
pub const INJECTIONS_QUERY: &str = include_str!("../../queries/injections.scm");

/// The injection query that marks the `text` nodes around PHP code as HTML.
///
/// Only valid for [`LANGUAGE_PHP`] (the `php_only` grammar has no `text` node); combine it
/// with [`INJECTIONS_QUERY`] when highlighting mixed HTML/PHP files.
pub const INJECTIONS_TEXT_QUERY: &str = include_str!("../../queries/injections-text.scm");

/// The symbol tagging query for PHP.
pub const TAGS_QUERY: &str = include_str!("../../queries/tags.scm");

#[cfg(test)]
mod tests {
    #[test]
    fn test_php_grammar() {
        let mut parser = tree_sitter::Parser::new();
        parser
            .set_language(&super::LANGUAGE_PHP.into())
            .expect("Error loading PHP parser");

        let code = r#"<?php echo "Hello, World!";"#;

        let tree = parser.parse(code, None).unwrap();
        let root = tree.root_node();
        assert!(!root.has_error());
    }

    #[test]
    fn test_php_only_grammar() {
        let mut parser = tree_sitter::Parser::new();
        parser
            .set_language(&super::LANGUAGE_PHP_ONLY.into())
            .expect("Error loading PHP-Only parser");

        let code = r#"echo "Hello, World!";"#;

        let tree = parser.parse(code, None).unwrap();
        let root = tree.root_node();
        assert!(!root.has_error());
    }

    #[test]
    fn test_queries_compile() {
        let php = super::LANGUAGE_PHP.into();
        let php_only = super::LANGUAGE_PHP_ONLY.into();
        for (name, language, source) in [
            ("php highlights", &php, super::HIGHLIGHTS_QUERY),
            ("php injections", &php, super::INJECTIONS_QUERY),
            ("php injections-text", &php, super::INJECTIONS_TEXT_QUERY),
            ("php tags", &php, super::TAGS_QUERY),
            ("php_only highlights", &php_only, super::HIGHLIGHTS_QUERY),
            ("php_only injections", &php_only, super::INJECTIONS_QUERY),
            ("php_only tags", &php_only, super::TAGS_QUERY),
        ] {
            tree_sitter::Query::new(language, source)
                .unwrap_or_else(|e| panic!("{name} query does not compile: {e}"));
        }
    }

    fn sequential_heredocs(prefix: &str, count: usize, tag: &str) -> String {
        let block = format!("$a = <<<{tag}\nx\n{tag};\n");
        let mut src = String::from(prefix);
        src.reserve(block.len() * count);
        for _ in 0..count {
            src.push_str(&block);
        }
        src
    }

    fn assert_no_error(language: tree_sitter_language::LanguageFn, code: &str) {
        let mut parser = tree_sitter::Parser::new();
        parser
            .set_language(&language.into())
            .expect("Error loading parser");
        let tree = parser.parse(code, None).unwrap();
        assert!(!tree.root_node().has_error());
    }

    #[test]
    fn test_many_sequential_heredocs() {
        let long_tag = "HEREDOC_".repeat(30);
        assert_no_error(
            super::LANGUAGE_PHP,
            &sequential_heredocs("<?php\n", 20, &long_tag),
        );
        assert_no_error(
            super::LANGUAGE_PHP,
            &sequential_heredocs("<?php\n", 250, "EOD"),
        );
        assert_no_error(
            super::LANGUAGE_PHP_ONLY,
            &sequential_heredocs("", 20, &long_tag),
        );
        assert_no_error(
            super::LANGUAGE_PHP_ONLY,
            &sequential_heredocs("", 250, "EOD"),
        );
    }
}
