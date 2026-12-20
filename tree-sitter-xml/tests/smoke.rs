//! Smoke and behaviour tests for both parsers of this crate:
//! - `test/corpus_smoke/xml/*` is parsed with `LANGUAGE_XML` and
//!   `test/corpus_smoke/dtd/*.dtd` with `LANGUAGE_DTD`; every file must parse with zero ERROR
//!   and zero MISSING nodes and the expected node kinds must appear across the corpus;
//! - the remaining tests pin down text that cannot sit in a corpus file (control characters,
//!   byte-order marks, UTF-16 input) and the scanner limits (long names, deep nesting,
//!   unterminated constructs, long runs of closing brackets).

use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use tree_sitter::{Language, Node, Parser, Tree};

fn corpus_files(subdir: &str) -> Vec<PathBuf> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("test/corpus_smoke").join(subdir);
    let mut paths: Vec<_> = fs::read_dir(&dir)
        .unwrap_or_else(|_| panic!("{} directory is missing", dir.display()))
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.is_file())
        .collect();
    paths.sort();
    paths
}

fn parser(language: Language) -> Parser {
    let mut parser = Parser::new();
    parser.set_language(&language).expect("Error loading parser");
    parser
}

fn xml() -> Parser {
    parser(tree_sitter_xml::LANGUAGE_XML.into())
}

fn dtd() -> Parser {
    parser(tree_sitter_xml::LANGUAGE_DTD.into())
}

fn parse(parser: &mut Parser, source: impl AsRef<[u8]>) -> Tree {
    parser.parse(source, None).expect("parser returned no tree")
}

fn first_problem(node: Node) -> Option<Node> {
    if node.is_error() || node.is_missing() {
        return Some(node);
    }
    let mut cursor = node.walk();
    let children: Vec<_> = node.children(&mut cursor).collect();
    children.into_iter().find_map(first_problem)
}

fn assert_clean(parser: &mut Parser, root_kind: &str, paths: &[PathBuf]) {
    for path in paths {
        let tree = parse(parser, fs::read(path).unwrap());
        let root = tree.root_node();
        assert_eq!(root.kind(), root_kind, "{}: unexpected root kind", path.display());
        if root.has_error() {
            let at = first_problem(root)
                .map(|n| format!("{} at {}", n.kind(), n.start_position()))
                .unwrap_or_default();
            panic!("{}: tree contains ERROR/MISSING nodes ({at})", path.display());
        }
    }
}

fn kinds(parser: &mut Parser, paths: &[PathBuf]) -> std::collections::HashSet<String> {
    let mut seen = std::collections::HashSet::new();
    for path in paths {
        let tree = parse(parser, fs::read(path).unwrap());
        let mut stack = vec![tree.root_node()];
        while let Some(node) = stack.pop() {
            seen.insert(node.kind().to_owned());
            let mut cursor = node.walk();
            stack.extend(node.children(&mut cursor));
        }
    }
    seen
}

#[test]
fn xml_smoke_corpus_parses_cleanly() {
    let paths = corpus_files("xml");
    assert!(paths.len() >= 12, "expected at least 12 XML corpus files, found {}", paths.len());
    assert_clean(&mut xml(), "document", &paths);
}

#[test]
fn dtd_smoke_corpus_parses_cleanly() {
    let paths = corpus_files("dtd");
    assert!(paths.len() >= 6, "expected at least 6 DTD corpus files, found {}", paths.len());
    assert_clean(&mut dtd(), "extSubset", &paths);
}

#[test]
fn expected_node_kinds_are_present() {
    let seen = kinds(&mut xml(), &corpus_files("xml"));
    for kind in [
        "XMLDecl", "doctypedecl", "element", "STag", "EmptyElemTag", "ETag", "Attribute", "AttValue",
        "CharData", "CharRef", "EntityRef", "Comment", "PI", "PITarget", "CDSect", "CData",
        "XmlModelPI", "StyleSheetPI", "PseudoAtt", "elementdecl", "AttlistDecl", "GEDecl", "PEDecl",
        "NotationDecl", "PEReference",
    ] {
        assert!(seen.contains(kind), "no `{kind}` node found anywhere in the XML corpus");
    }
    let seen = kinds(&mut dtd(), &corpus_files("dtd"));
    for kind in [
        "elementdecl", "AttlistDecl", "AttDef", "Enumeration", "NotationType", "GEDecl", "PEDecl",
        "NotationDecl", "PEReference", "conditionalSect", "ignoreSectContents", "TextDecl", "Comment", "PI",
    ] {
        assert!(seen.contains(kind), "no `{kind}` node found anywhere in the DTD corpus");
    }
}

fn clean(parser: &mut Parser, source: impl AsRef<[u8]>) -> bool {
    !parse(parser, source).root_node().has_error()
}

#[test]
fn byte_order_mark_is_accepted_only_at_the_start() {
    let mut p = xml();
    assert!(clean(&mut p, "\u{feff}<?xml version=\"1.0\"?>\n<a/>\n"));
    assert!(clean(&mut p, "\u{feff}<a/>"));
    assert!(!clean(&mut p, "<a/>\u{feff}"));
    assert!(clean(&mut p, "<a>\u{feff}</a>"), "U+FEFF inside content is character data");
    assert!(clean(&mut dtd(), "\u{feff}<!ELEMENT a EMPTY>\n"));
}

#[test]
fn xml_declaration_must_be_first() {
    let mut p = xml();
    assert!(clean(&mut p, "<?xml version=\"1.0\"?>\n<a/>"));
    assert!(!clean(&mut p, " <?xml version=\"1.0\"?>\n<a/>"));
    assert!(!clean(&mut p, "\n<?xml version=\"1.0\"?>\n<a/>"));
    // a processing instruction named like the declaration is never a plain PI
    assert!(!clean(&mut p, "<a/><?XML version=\"1.0\"?>"));
}

#[test]
fn characters_outside_the_xml_char_production_are_errors() {
    let mut p = xml();
    for source in [
        "<a>x\u{1}y</a>",
        "<a><!-- x\u{2} --></a>",
        "<a b=\"x\u{3}\"/>",
        "<a><?pi x\u{4}?></a>",
        "<a><![CDATA[x\u{5}]]></a>",
        "<a>\u{fffe}</a>",
        "<a>\u{ffff}</a>",
    ] {
        assert!(!clean(&mut p, source), "accepted {source:?}");
    }
    for source in ["<a>\t\r\n \u{85} \u{d7ff} \u{e000} \u{fffd} \u{10000} \u{10ffff}</a>"] {
        assert!(clean(&mut p, source), "rejected {source:?}");
    }
}

#[test]
fn character_references_are_range_checked() {
    let mut p = xml();
    // XML 1.1 allows references to C0 controls, so `&#1;` is not an error in every version
    for ok in ["&#1;", "&#x9;", "&#xD7FF;", "&#xE000;", "&#xFFFD;", "&#x10000;", "&#x10FFFF;", "&#00065;", "&#x0041;"] {
        assert!(clean(&mut p, format!("<a>{ok}</a>")), "rejected {ok}");
    }
    for bad in ["&#0;", "&#x0;", "&#xD800;", "&#xDFFF;", "&#xFFFE;", "&#xFFFF;", "&#x110000;", "&#;", "&#x;", "&#X41;", "&#x-1;"] {
        assert!(!clean(&mut p, format!("<a>{bad}</a>")), "accepted {bad}");
    }
}

#[test]
fn name_characters_follow_the_fifth_edition() {
    let mut p = xml();
    for name in ["données", "日本語", "_a.b-c:d", "a\u{b7}", "a\u{10000}", "\u{c0}", "a\u{300}"] {
        assert!(clean(&mut p, format!("<{name}/>")), "rejected {name:?}");
    }
    for name in ["1a", "-a", ".a", "a b", "a\u{d7}", "\u{300}a", "a\u{1}"] {
        assert!(!clean(&mut p, format!("<{name}/>")), "accepted {name:?}");
    }
}

#[test]
fn utf16_input_is_parsed_through_the_utf16_entry_point() {
    let source = "\u{feff}<?xml version=\"1.0\" encoding=\"UTF-16\"?>\n<données a=\"é\">日本語 \u{1f600}</données>\n";
    let units: Vec<u16> = source.encode_utf16().collect();
    let mut p = xml();
    let tree = p.parse_utf16_le(&units, None).unwrap();
    assert!(!tree.root_node().has_error(), "{}", tree.root_node().to_sexp());
    let bytes: Vec<u8> = units.iter().flat_map(|u| u.to_be_bytes()).collect();
    // the byte-oriented API reads UTF-8; swapped halves must at least not crash or hang
    let _ = parse(&mut p, bytes);
}

#[test]
fn long_tag_names_and_deep_nesting_stay_correct() {
    let mut p = xml();
    // a name longer than the scanner keeps whole in its saved state
    let long = "n".repeat(300);
    assert!(clean(&mut p, format!("<{long}><{long}/></{long}>")));
    assert!(!clean(&mut p, format!("<{long}x></{long}y>")));
    assert!(!clean(&mut p, format!("<{long}></{}>", "n".repeat(299))));
    // nesting far deeper than the saved state can hold: every end tag must still be checked
    for depth in [10usize, 300, 3000] {
        let open: String = (0..depth).map(|i| format!("<e{i}>")).collect();
        let close: String = (0..depth).rev().map(|i| format!("</e{i}>")).collect();
        assert!(clean(&mut p, format!("{open}x{close}")), "depth {depth}");
        let wrong: String = (0..depth).rev().map(|i| format!("</e{}>", if i == depth - 1 { 99999 } else { i })).collect();
        assert!(!clean(&mut p, format!("{open}x{wrong}")), "wrong innermost end tag at depth {depth}");
    }
}

#[test]
fn unterminated_input_returns_a_tree_without_hanging() {
    let started = Instant::now();
    let mut p = xml();
    for source in [
        "<a><![CDATA[never closed", "<a><!-- never closed", "<a><?pi never closed", "<a b=\"never closed",
        "<!DOCTYPE a [ <!ELEMENT a (b", "<a>&", "<a>&#", "<a><", "<a></", "<![CDATA[", "<?", "<!",
    ] {
        assert!(!clean(&mut p, source), "accepted {source:?}");
    }
    let mut d = dtd();
    for source in ["<![IGNORE[ never closed", "<!ELEMENT a (", "<!ATTLIST a b (c|", "<?xml encoding=\"x\"", "%a"] {
        assert!(!clean(&mut d, source), "accepted {source:?}");
    }
    assert!(started.elapsed() < Duration::from_secs(10));
}

#[test]
fn long_runs_of_closing_brackets_are_linear() {
    let started = Instant::now();
    let mut p = xml();
    let run = "]".repeat(1 << 20);
    assert!(clean(&mut p, format!("<a><![CDATA[{run}]]></a>")));
    assert!(clean(&mut p, format!("<a><![CDATA[x{run}]]></a>")));
    assert!(!clean(&mut p, format!("<a>x{run}></a>")), "]]> is not allowed in text");
    assert!(clean(&mut p, format!("<a>x{run}</a>")));
    assert!(started.elapsed() < Duration::from_secs(10), "took {:?}", started.elapsed());
}

#[test]
fn ignored_sections_nest_and_end_at_the_matching_bracket() {
    let mut d = dtd();
    assert!(clean(&mut d, "<![IGNORE[ <![INCLUDE[ x ]]> y ]]>\n<!ELEMENT a EMPTY>"));
    assert!(clean(&mut d, "<![IGNORE[ <!ELEMENT broken ( ]]>\n<!ELEMENT a EMPTY>"));
    assert!(!clean(&mut d, "<![IGNORE[ <![IGNORE[ x ]]>"));
    let tree = parse(&mut d, "<![IGNORE[ a <![ b ]]> c ]]><!ELEMENT a EMPTY>");
    let root = tree.root_node();
    let mut cursor = root.walk();
    let section = root.children(&mut cursor).find(|n| n.kind() == "conditionalSect").unwrap();
    assert_eq!(section.child(section.child_count() - 2).map(|n| n.kind()), Some("ignoreSectContents"));
}
