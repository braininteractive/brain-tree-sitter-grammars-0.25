//! CRLF line breaks give the tree of LF line breaks, and no leaf ends with
//! the CR (pug reads `\r\n` as one line break; a corpus test shows node kinds,
//! not their text).

use tree_sitter::{Node, Parser, Tree};

const SAMPLE: &str = "doctype html
html(lang=\"en\")

  head
    title= page.title
    include partials/meta.pug
    script.
      var a = 1;

      var b = 2;
  body
    //- a comment
      over two lines
    mixin card(title, opts = {big: true})
      .card(class=opts.big ? 'big' : '')= title
    +card('A')
    -
    each item in items
      li #[strong= item.name] and #{item.note}
    else
      p none
    case kind
      when 'a': span A
      default: span other
    p
      | piped text
      |
    :markdown-it
      # Heading
    .footer
      a(href=\"/\"
        title='home') Home
";

fn parse(source: &str) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_pug::LANGUAGE.into())
        .expect("Error loading Pug parser");
    parser.parse(source, None).expect("parser returned no tree")
}

fn shape(node: Node, depth: usize, out: &mut Vec<(usize, String)>) {
    out.push((depth, node.kind().to_string()));
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        shape(child, depth + 1, out);
    }
}

fn leaves_ending_with_cr(node: Node, source: &[u8], out: &mut Vec<String>) {
    if node.child_count() == 0 {
        let text = &source[node.start_byte()..node.end_byte()];
        if text.ends_with(b"\r") {
            out.push(format!("{} {:?}", node.kind(), String::from_utf8_lossy(text)));
        }
    }
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        leaves_ending_with_cr(child, source, out);
    }
}

#[test]
fn crlf_gives_the_tree_of_lf() {
    let crlf = SAMPLE.replace('\n', "\r\n");
    let (lf_tree, crlf_tree) = (parse(SAMPLE), parse(&crlf));
    assert!(!lf_tree.root_node().has_error(), "{}", lf_tree.root_node().to_sexp());
    let (mut a, mut b) = (Vec::new(), Vec::new());
    shape(lf_tree.root_node(), 0, &mut a);
    shape(crlf_tree.root_node(), 0, &mut b);
    assert_eq!(a, b, "CRLF tree: {}", crlf_tree.root_node().to_sexp());
}

#[test]
fn crlf_is_not_line_content() {
    let crlf = SAMPLE.replace('\n', "\r\n");
    let tree = parse(&crlf);
    let mut found = Vec::new();
    leaves_ending_with_cr(tree.root_node(), crlf.as_bytes(), &mut found);
    assert!(found.is_empty(), "leaves ending with a CR: {found:?}");
}
