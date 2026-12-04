//! This crate provides Matlab language support for the [tree-sitter][] parsing library.
//!
//! Typically, you will use the [LANGUAGE][] constant to add this language to a
//! tree-sitter [Parser][], and then use the parser to parse some code:
//!
//! ```
//! let code = r#"
//! function y = scale(x, factor)
//! arguments
//!     x double
//!     factor (1,1) double = 2
//! end
//! y = x' * factor; % transpose, then scale
//! end
//! "#;
//! let mut parser = tree_sitter::Parser::new();
//! let language = tree_sitter_matlab::LANGUAGE;
//! parser
//!     .set_language(&language.into())
//!     .expect("Error loading Matlab parser");
//! let tree = parser.parse(code, None).unwrap();
//! assert!(!tree.root_node().has_error());
//! ```
//!
//! [Parser]: https://docs.rs/tree-sitter/*/tree_sitter/struct.Parser.html
//! [tree-sitter]: https://tree-sitter.github.io/

use tree_sitter_language::LanguageFn;

extern "C" {
    fn tree_sitter_matlab() -> *const ();
}

/// The tree-sitter [`LanguageFn`][LanguageFn] for this grammar.
///
/// [LanguageFn]: https://docs.rs/tree-sitter-language/*/tree_sitter_language/struct.LanguageFn.html
pub const LANGUAGE: LanguageFn = unsafe { LanguageFn::from_raw(tree_sitter_matlab) };

/// The content of the [`node-types.json`][] file for this grammar.
///
/// [`node-types.json`]: https://tree-sitter.github.io/tree-sitter/using-parsers/6-static-node-types
pub const NODE_TYPES: &str = include_str!("../../src/node-types.json");

/// The syntax highlighting query for this grammar (`queries/neovim/highlights.scm`,
/// the file `tree-sitter.json` points at).
pub const HIGHLIGHTS_QUERY: &str = include_str!("../../queries/neovim/highlights.scm");

/// The injection query for this grammar (`queries/neovim/injections.scm`).
pub const INJECTIONS_QUERY: &str = include_str!("../../queries/neovim/injections.scm");

/// The local-variable query for this grammar (`queries/neovim/locals.scm`).
pub const LOCALS_QUERY: &str = include_str!("../../queries/neovim/locals.scm");

/// The symbol tagging query for this grammar (`queries/neovim/tags.scm`).
pub const TAGS_QUERY: &str = include_str!("../../queries/neovim/tags.scm");

/// The folds query for this grammar (`queries/neovim/folds.scm`).
pub const FOLDS_QUERY: &str = include_str!("../../queries/neovim/folds.scm");

/// The indents query for this grammar (`queries/neovim/indents.scm`).
pub const INDENTS_QUERY: &str = include_str!("../../queries/neovim/indents.scm");

#[cfg(test)]
mod tests {
    #[test]
    fn test_can_load_grammar() {
        let mut parser = tree_sitter::Parser::new();
        parser
            .set_language(&super::LANGUAGE.into())
            .expect("Error loading Matlab parser");
    }

    #[test]
    fn test_queries_compile() {
        let language = super::LANGUAGE.into();
        for (name, source) in [
            ("highlights", super::HIGHLIGHTS_QUERY),
            ("injections", super::INJECTIONS_QUERY),
            ("locals", super::LOCALS_QUERY),
            ("tags", super::TAGS_QUERY),
            ("folds", super::FOLDS_QUERY),
            ("indents", super::INDENTS_QUERY),
        ] {
            if let Err(error) = tree_sitter::Query::new(&language, source) {
                panic!("{name} query does not compile: {error}");
            }
        }
    }
}
