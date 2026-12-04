//! The injection query names exactly one language for every embedded region,
//! with the region's exact text, when run by the tree-sitter runtime itself.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use tree_sitter::{Language, Parser, Query, QueryCursor, StreamingIterator};

/// (start byte, end byte) -> languages named for that range, plus the text.
fn injections(src: &str) -> BTreeMap<(usize, usize), (Vec<String>, String)> {
    let language: Language = tree_sitter_vue::LANGUAGE.into();
    let mut parser = Parser::new();
    parser.set_language(&language).unwrap();
    let tree = parser.parse(src, None).unwrap();
    let query = Query::new(&language, tree_sitter_vue::INJECTIONS_QUERY).expect("query compiles");
    let content = query.capture_index_for_name("injection.content").unwrap();

    let mut out: BTreeMap<(usize, usize), (Vec<String>, String)> = BTreeMap::new();
    let mut cursor = QueryCursor::new();
    let mut matches = cursor.matches(&query, tree.root_node(), src.as_bytes());
    while let Some(m) = matches.next() {
        let lang = query
            .property_settings(m.pattern_index)
            .iter()
            .find(|p| &*p.key == "injection.language")
            .and_then(|p| p.value.as_deref())
            .expect("every pattern sets injection.language")
            .to_string();
        for c in m.captures.iter().filter(|c| c.index == content) {
            let range = (c.node.start_byte(), c.node.end_byte());
            let text = c.node.utf8_text(src.as_bytes()).unwrap().to_string();
            out.entry(range).or_insert_with(|| (Vec::new(), text)).0.push(lang.clone());
        }
    }
    out
}

fn languages_of(found: &BTreeMap<(usize, usize), (Vec<String>, String)>, text: &str) -> Vec<String> {
    found
        .values()
        .find(|(_, t)| t.trim() == text.trim())
        .map(|(l, _)| l.clone())
        .unwrap_or_else(|| panic!("no injection for {text:?}; found {found:#?}"))
}

#[test]
fn every_block_gets_one_language() {
    let src = r#"<template>
  <button :disabled="busy" @click="save(item)" style="color: red">{{ count + 1 }}</button>
</template>

<script>
export default { name: "Plain" }
</script>

<script setup lang="ts">
const count = ref<number>(0)
</script>

<style>
.a { color: blue }
</style>

<style scoped lang="scss">
.b { .c { color: green } }
</style>

<style lang="less">
@x: 1px;
</style>

<i18n lang="yaml">
en:
  hello: Hello
</i18n>

<i18n>
{ "fr": { "hello": "Bonjour" } }
</i18n>

<docs>
# Button
</docs>
"#;
    let found = injections(src);
    for (langs, text) in found.values() {
        assert_eq!(langs.len(), 1, "{text:?} got several languages: {langs:?}");
    }
    let expect = [
        ("busy", "typescript"),
        ("save(item)", "typescript"),
        ("color: red", "css"),
        (" count + 1 ", "typescript"),
        ("export default { name: \"Plain\" }", "javascript"),
        ("const count = ref<number>(0)", "typescript"),
        (".a { color: blue }", "css"),
        (".b { .c { color: green } }", "scss"),
        ("@x: 1px;", "less"),
        ("en:\n  hello: Hello", "yaml"),
        ("{ \"fr\": { \"hello\": \"Bonjour\" } }", "json"),
        ("# Button", "markdown"),
    ];
    for (text, lang) in expect {
        assert_eq!(languages_of(&found, text), vec![lang.to_string()], "region {text:?}");
    }
}

#[test]
fn smoke_corpus_regions_are_named_once() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke");
    let language: Language = tree_sitter_vue::LANGUAGE.into();
    let mut parser = Parser::new();
    parser.set_language(&language).unwrap();
    let mut regions = 0;
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        let src = fs::read_to_string(&path).unwrap();
        let found = injections(&src);
        // Every <script>/<style> body must be covered by exactly one language.
        let tree = parser.parse(&src, None).unwrap();
        let mut stack = vec![tree.root_node()];
        while let Some(node) = stack.pop() {
            if matches!(node.kind(), "script_element" | "style_element") {
                let mut c = node.walk();
                let raw = node.children(&mut c).find(|n| n.kind() == "raw_text");
                if let Some(raw) = raw {
                    let langs = found
                        .get(&(raw.start_byte(), raw.end_byte()))
                        .map(|(l, _)| l.clone())
                        .unwrap_or_default();
                    assert_eq!(langs.len(), 1, "{}: {} has languages {langs:?}", path.display(), node.kind());
                    regions += 1;
                }
            }
            let mut c = node.walk();
            stack.extend(node.children(&mut c));
        }
    }
    assert!(regions >= 8, "expected the smoke corpus to hold at least 8 script/style blocks, saw {regions}");
}
