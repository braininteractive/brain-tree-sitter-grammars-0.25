//! Hostile-input regressions for the external scanner.
//!
//! The runtime counts a column from the start of its line. The scanner asked
//! for it at every position of an error recovery, so a long line that fails
//! to parse took time proportional to the square of its length: 100,000 `[`
//! then 100,000 `]` on one line took 51 s. A parse past the time limit is
//! cancelled, so a regression fails instead of hanging.

use std::time::{Duration, Instant};

use tree_sitter::{ParseOptions, ParseState, Parser, Tree};

fn parse_within(source: &[u8], limit: Duration) -> Option<Tree> {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_pug::LANGUAGE.into())
        .expect("Error loading Pug parser");
    let start = Instant::now();
    let mut past_limit = |_: &ParseState| start.elapsed() > limit;
    parser.parse_with_options(
        &mut |byte, _| &source[byte.min(source.len())..],
        None,
        Some(ParseOptions::new().progress_callback(&mut past_limit)),
    )
}

#[test]
fn error_recovery_on_a_long_line_takes_linear_time() {
    let mut source = vec![b'['; 100_000];
    source.extend(std::iter::repeat(b']').take(100_000));
    let tree = parse_within(&source, Duration::from_secs(10))
        .expect("200 KB of brackets on one line must parse within 10 s");
    assert_eq!(tree.root_node().end_byte(), source.len());
}
