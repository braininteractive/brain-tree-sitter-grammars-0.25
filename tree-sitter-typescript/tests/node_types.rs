//! Every visible named node kind of the parser (aliases included) has its own
//! entry in `NODE_TYPES`: a kind found in a tree can always be looked up there.

use std::collections::HashSet;

use tree_sitter::Language;

/// Named kinds with a top-level entry (`"type": ..., "named": true` at depth 1).
fn named_entries(node_types: &str) -> HashSet<String> {
    let lines: Vec<&str> = node_types.lines().collect();
    lines
        .windows(2)
        .filter(|w| w[1].trim_end_matches(',') == "    \"named\": true")
        .filter_map(|w| w[0].strip_prefix("    \"type\": \""))
        .filter_map(|rest| rest.strip_suffix("\","))
        .map(|kind| kind.replace("\\\\", "\\").replace("\\\"", "\""))
        .collect()
}

fn missing_kinds(language: &Language, node_types: &str) -> Vec<String> {
    let entries = named_entries(node_types);
    assert!(!entries.is_empty(), "no named entry read from node-types.json");
    let mut missing: Vec<String> = (0..language.node_kind_count() as u16)
        .filter(|&id| language.node_kind_is_visible(id) && language.node_kind_is_named(id))
        .filter_map(|id| language.node_kind_for_id(id))
        .filter(|kind| !entries.contains(*kind))
        .map(str::to_owned)
        .collect();
    missing.sort();
    missing.dedup();
    missing
}

#[test]
fn every_visible_named_kind_has_a_node_types_entry() {
    for (name, language, node_types) in [
        ("typescript", tree_sitter_typescript::LANGUAGE_TYPESCRIPT, tree_sitter_typescript::TYPESCRIPT_NODE_TYPES),
        ("tsx", tree_sitter_typescript::LANGUAGE_TSX, tree_sitter_typescript::TSX_NODE_TYPES),
    ] {
        let language: Language = language.into();
        let missing = missing_kinds(&language, node_types);
        assert!(missing.is_empty(), "{name}: visible named kinds without a node-types entry: {missing:?}");
    }
}
