//! fork.24: names and operations inside variable references, and the command
//! or string of a FOR /F set.
use tree_sitter::{Node, Parser};

fn parse(source: &str) -> tree_sitter::Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_cmd::LANGUAGE.into())
        .expect("loading Cmd grammar");
    let tree = parser.parse(source, None).expect("tree");
    assert!(
        !tree.root_node().has_error(),
        "{source}: {}",
        tree.root_node().to_sexp()
    );
    tree
}

fn find<'a>(node: Node<'a>, kind: &str, out: &mut Vec<Node<'a>>) {
    if node.kind() == kind {
        out.push(node);
    }
    for i in 0..node.child_count() {
        find(node.child(i).unwrap(), kind, out);
    }
}

fn texts(source: &str, kind: &str) -> Vec<String> {
    let tree = parse(source);
    let mut nodes = Vec::new();
    find(tree.root_node(), kind, &mut nodes);
    nodes
        .iter()
        .map(|n| source[n.byte_range()].to_string())
        .collect()
}

fn field_text(source: &str, kind: &str, field: &str) -> Vec<String> {
    let tree = parse(source);
    let mut nodes = Vec::new();
    find(tree.root_node(), kind, &mut nodes);
    nodes
        .iter()
        .filter_map(|n| n.child_by_field_name(field))
        .map(|n| source[n.byte_range()].to_string())
        .collect()
}

#[test]
fn reference_names_are_variable_names() {
    let source = "echo %x% !z! %PATH:a=b% !y:~1,2! %my var%\n";
    assert_eq!(
        texts(source, "variable_name"),
        ["x", "z", "PATH", "y", "my var"]
    );
    assert_eq!(field_text(source, "variable", "name"), ["x", "PATH", "my var"]);
    assert_eq!(field_text(source, "delayed_variable", "name"), ["z", "y"]);
}

#[test]
fn a_read_and_its_set_meet_by_the_name_text() {
    let source = "set x=1\necho %x%\n";
    assert_eq!(texts(source, "variable_name"), ["x", "x"]);
}

#[test]
fn substitution_parts() {
    let source = "echo %x:a=b% %x:*a=% !x:ab=c!\n";
    assert_eq!(
        texts(source, "substitution_pattern"),
        ["a", "*a", "ab"]
    );
    assert_eq!(texts(source, "substitution_replacement"), ["b", "c"]);
    assert_eq!(texts(source, "variable_substitution"), [":a=b", ":*a=", ":ab=c"]);
}

#[test]
fn substring_parts() {
    let source = "echo %x:~0,3% %x:~-3% %x:~0,-1% !x:~2!\n";
    assert_eq!(texts(source, "substring_offset"), ["0", "-3", "0", "2"]);
    assert_eq!(texts(source, "substring_length"), ["3", "-1"]);
}

#[test]
fn a_colon_without_an_equals_sign_ends_the_name() {
    let source = "echo %a:b% !a:b! %a:%\n";
    assert_eq!(texts(source, "variable_name"), ["a", "a", "a"]);
    assert_eq!(texts(source, "substitution_pattern"), ["b", "b"]);
    assert!(texts(source, "substitution_replacement").is_empty());
}

#[test]
fn delayed_names_follow_the_caret_rule() {
    // `^^` leaves a caret that escapes the colon; one caret is already gone.
    let source = "echo !x^^:a=b! !x^:a=b!\n";
    assert_eq!(texts(source, "variable_name"), ["x^^:a=b", "x^"]);
    assert_eq!(texts(source, "substitution_pattern"), ["a"]);
}

#[test]
fn percent_references_nest_in_delayed_references() {
    let source = "echo !s:~%i%,%n%! !s:%a%=%b%! !%name%!\n";
    let tree = parse(source);
    let mut offsets = Vec::new();
    find(tree.root_node(), "substring_offset", &mut offsets);
    assert_eq!(offsets.len(), 1);
    assert_eq!(&source[offsets[0].byte_range()], "%i%");
    assert_eq!(offsets[0].named_child(0).unwrap().kind(), "variable");
    assert_eq!(texts(source, "substring_length"), ["%n%"]);
    assert_eq!(texts(source, "substitution_pattern"), ["%a%"]);
    assert_eq!(texts(source, "substitution_replacement"), ["%b%"]);
    let mut names = Vec::new();
    find(tree.root_node(), "variable_name", &mut names);
    let outer: Vec<_> = names.iter().filter(|n| n.named_child_count() > 0).collect();
    assert_eq!(outer.len(), 1);
    assert_eq!(&source[outer[0].byte_range()], "%name%");
    // A delayed reference with no percent reference is unchanged.
    assert!(texts("echo !s:~3,1!\n", "variable").is_empty());
}

#[test]
fn parameters_share_the_number_node() {
    let source = "echo %1 %~1 %~dp0 %~$PATH:2\n";
    assert_eq!(texts(source, "parameter_number"), ["1", "1", "0", "2"]);
    assert_eq!(texts(source, "parameter"), ["%1"]);
    assert_eq!(texts(source, "parameter_tilde"), ["%~1", "%~dp0", "%~$PATH:2"]);
    assert_eq!(texts(source, "parameter_modifiers"), ["~", "~dp", "~"]);
    assert_eq!(texts(source, "parameter_search"), ["$PATH:"]);
}

#[test]
fn loop_variables_keep_their_kinds() {
    let source = "for %%a in (x) do echo %%a %%~nxa\n";
    assert_eq!(texts(source, "loop_variable_declaration"), ["%%a"]);
    assert_eq!(texts(source, "loop_variable"), ["%%a", "%%~nxa"]);
}

#[test]
fn for_f_command_is_one_node_holding_the_command() {
    let source = "for /f \"tokens=1\" %%a in ('dir /b') do echo %%a\n";
    assert_eq!(texts(source, "for_command"), ["'dir /b'"]);
    assert_eq!(field_text(source, "for_command", "command"), ["dir /b"]);
    let source = "for /f \"usebackq\" %%b in (`ver`) do echo %%b\n";
    assert_eq!(texts(source, "for_command"), ["`ver`"]);
}

#[test]
fn for_f_command_reads_caret_escaped_operators() {
    let source = "for /f %%a in ('dir /b ^| find \"x\" ^>nul') do echo %%a\n";
    let tree = parse(source);
    let mut pipes = Vec::new();
    find(tree.root_node(), "pipeline", &mut pipes);
    assert_eq!(pipes.len(), 1);
    let right = pipes[0].child_by_field_name("right").unwrap();
    assert_eq!(&source[right.byte_range()], "find \"x\" ^>nul");
    let mut redirects = Vec::new();
    find(tree.root_node(), "redirect_file", &mut redirects);
    assert_eq!(&source[redirects[0].byte_range()], "^>nul");
    let source = "for /f %%a in ('a ^& b ^&^& c ^|^| d') do echo %%a\n";
    assert_eq!(texts(source, "seq_list").len(), 1);
    assert_eq!(texts(source, "and_list").len(), 1);
    assert_eq!(texts(source, "or_list").len(), 1);
    let source = "for /f %%a in ('x 2^>^&1') do echo %%a\n";
    assert_eq!(texts(source, "redirect_dup"), ["2^>^&1"]);
}

#[test]
fn for_f_set_may_span_lines() {
    for source in [
        "for /f %%a in (\n  'dir /b'\n) do echo %%a\n",
        "for /f %%a in ('dir /b'\n) do echo %%a\n",
        "for /f %%a in (\r\n 'dir /b'\r\n) do echo %%a\r\n",
    ] {
        assert_eq!(texts(source, "for_command"), ["'dir /b'"], "{source:?}");
        assert_eq!(field_text(source, "for_command", "command"), ["dir /b"]);
    }
    let source = "for /f %%a in (\n \"a b\"\n) do echo %%a\n";
    assert_eq!(texts(source, "for_string"), ["\"a b\""]);
}

#[test]
fn for_f_command_ends_at_the_last_quote() {
    let source = "for /f %%a in ('ps -Format 'yyyy'') do echo %%a\n";
    assert_eq!(field_text(source, "for_command", "command"), ["ps -Format 'yyyy'"]);
    assert_eq!(texts(source, "argument").len(), 3);
    let source = "for /f %%a in ('wmic where name^\x3d'x.exe' get id') do echo %%a\n";
    assert_eq!(texts(source, "argument")[1], "name^\x3d'x.exe'");
    let source = "for /f %%a in ('echo it''s') do echo %%a\n";
    assert_eq!(texts(source, "argument")[0], "it''s");
}

#[test]
fn for_f_empty_command() {
    let source = "for /f %%a in ('') do echo %%a\n";
    assert_eq!(texts(source, "for_command"), ["''"]);
    assert!(texts(source, "command").len() == 1);
}

#[test]
fn for_f_strings_and_file_names() {
    let source = "for /f %%a in (\"a b\") do echo %%a\n";
    assert_eq!(texts(source, "for_string"), ["\"a b\""]);
    let source = "for /f \"usebackq\" %%a in ('a b') do echo %%a\n";
    assert_eq!(texts(source, "for_string"), ["'a b'"]);
    assert_eq!(texts(source, "text"), ["a b"]);
    let source = "for /f \"usebackq\" %%a in (\"a b.txt\") do echo %%a\n";
    assert_eq!(texts(source, "for_file_name"), ["\"a b.txt\""]);
}

#[test]
fn for_f_file_names_and_other_sets_stay_arguments() {
    for source in [
        "for /f %%c in (list.txt) do echo %%c\n",
        "for %%a in ('dir /b') do echo %%a\n",
        "for /f %%a in (`dir`) do echo %%a\n",
        "for /f \"delims=usebackq\" %%a in (`ver`) do echo %%a\n",
    ] {
        assert!(texts(source, "for_command").is_empty(), "{source}");
        assert!(texts(source, "for_string").is_empty(), "{source}");
    }
}

// Editing inside a reference or a FOR /F command gives the tree a fresh parse
// would give.
#[test]
fn incremental_edits_match_fresh_parses() {
    use tree_sitter::{InputEdit, Point};
    let source = concat!(
        "echo %x% !y:a=b! %z:~1,2% %1 %~dp0\n",
        "for /f \"usebackq\" %%a in (`dir ^| find \"x\" ^>nul`) do echo %%a\n",
        "for /f %%a in ('ver 2^>^&1') do echo %%a\n",
        "for /f \"usebackq\" %%a in ('a b') do echo %%a\n",
    );
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_cmd::LANGUAGE.into())
        .unwrap();
    for at in 0..source.len() {
        for (insert, removed) in [("a", 0usize), ("%", 0), ("'", 0), ("^", 0), ("", 1)] {
            if removed > 0 && at + removed > source.len() {
                continue;
            }
            let mut edited = source.to_string();
            edited.replace_range(at..at + removed, insert);
            let mut tree = parser.parse(source, None).unwrap();
            let row = |text: &str, byte: usize| text[..byte].matches('\n').count();
            let col = |text: &str, byte: usize| {
                byte - text[..byte].rfind('\n').map_or(0, |p| p + 1)
            };
            tree.edit(&InputEdit {
                start_byte: at,
                old_end_byte: at + removed,
                new_end_byte: at + insert.len(),
                start_position: Point::new(row(source, at), col(source, at)),
                old_end_position: Point::new(
                    row(source, at + removed),
                    col(source, at + removed),
                ),
                new_end_position: Point::new(
                    row(&edited, at + insert.len()),
                    col(&edited, at + insert.len()),
                ),
            });
            let incremental = parser.parse(&edited, Some(&tree)).unwrap();
            let fresh = parser.parse(&edited, None).unwrap();
            assert_eq!(
                incremental.root_node().to_sexp(),
                fresh.root_node().to_sexp(),
                "edit at {at} inserting {insert:?} removing {removed}"
            );
        }
    }
}
