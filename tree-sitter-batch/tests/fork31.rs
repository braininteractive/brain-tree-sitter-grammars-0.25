//! fork.31: signs that end the name of an internal command, plain text beside
//! an expansion in a name, FOR /F sets over several lines, and label names
//! that end at the first blank.
use tree_sitter::{Node, Parser, Tree};

fn parse_any(source: &str) -> Tree {
    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_cmd::LANGUAGE.into())
        .expect("loading Cmd grammar");
    parser.parse(source, None).expect("tree")
}

fn parse(source: &str) -> Tree {
    let tree = parse_any(source);
    assert!(
        !tree.root_node().has_error(),
        "{source:?}: {}",
        tree.root_node().to_sexp()
    );
    tree
}

fn find<'a>(node: Node<'a>, kind: &str, out: &mut Vec<Node<'a>>) {
    if node.kind() == kind {
        out.push(node);
    }
    for i in 0..node.child_count() {
        find(node.child(i).expect("child"), kind, out);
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

/// The first node of a kind with the kind and text of each child.
fn parts(source: &str, kind: &str) -> Vec<(String, String)> {
    let tree = parse(source);
    let mut nodes = Vec::new();
    find(tree.root_node(), kind, &mut nodes);
    let node = nodes
        .first()
        .unwrap_or_else(|| panic!("{source:?}: {kind}"));
    (0..node.child_count())
        .map(|i| node.child(i).expect("child"))
        .map(|n| (n.kind().to_string(), source[n.byte_range()].to_string()))
        .collect()
}

fn pairs(expected: &[(&str, &str)]) -> Vec<(String, String)> {
    expected
        .iter()
        .map(|(kind, text)| (kind.to_string(), text.to_string()))
        .collect()
}

/// The name of the first command, and the text of each of its arguments.
fn command(source: &str) -> (String, Vec<String>) {
    let tree = parse(source);
    let mut nodes = Vec::new();
    find(tree.root_node(), "command", &mut nodes);
    let command = nodes.first().unwrap_or_else(|| panic!("{source:?}"));
    let name = command.child_by_field_name("name").expect("name");
    let mut cursor = command.walk();
    let arguments = command
        .children_by_field_name("argument", &mut cursor)
        .map(|n| source[n.byte_range()].to_string())
        .collect();
    (source[name.byte_range()].to_string(), arguments)
}

// ---------------------------------------------------------------------------
// The sign after an internal command
// ---------------------------------------------------------------------------

#[test]
fn echo_skips_the_sign_after_its_name() {
    for sign in [".", ":", "/", "\\", "+", "(", "[", "]"] {
        for (rest, arguments) in [
            ("", vec![]),
            ("text", vec!["text"]),
            ("usage: tool [options]", vec!["usage:", "tool", "[options]"]),
            (" text", vec!["text"]),
            ("%x%", vec!["%x%"]),
            ("\"a b\"", vec!["\"a b\""]),
            ("(text)", vec!["(text)"]),
            ("^<tag^>", vec!["^<tag^>"]),
            ("2", vec!["2"]),
        ] {
            let source = format!("echo{sign}{rest}\n");
            assert_eq!(
                command(&source),
                (
                    "echo".to_string(),
                    arguments.iter().map(|a| a.to_string()).collect()
                ),
                "{source:?}"
            );
            let children = parts(&source, "command");
            assert_eq!(children[1], (sign.to_string(), sign.to_string()));
            let tree = parse(&source);
            let command = tree.root_node().named_child(0).expect("command");
            assert!(!command.child(1).expect("sign").is_named());
        }
    }
}

#[test]
fn a_digit_after_the_echo_sign_is_text() {
    for source in ["echo.2>out\n", "echo]2>out\n", "echo:2>out\n"] {
        assert_eq!(command(source), ("echo".into(), vec!["2".into()]));
        assert!(texts(source, "file_descriptor").is_empty(), "{source:?}");
        assert_eq!(texts(source, "redirect_file"), [">out"]);
    }
    // A blank separates the digit from the sign, so it is a descriptor.
    assert_eq!(texts("echo. 2>out\n", "file_descriptor"), ["2"]);
    // The line stays empty, and its redirection is right after the sign.
    assert_eq!(command("echo.>out\n"), ("echo".into(), vec![]));
    assert_eq!(texts("echo.>>out\n", "redirect_file"), [">>out"]);
    // A parenthesis ends a word for cmd, so the digit after it starts one.
    for source in ["echo(2>out\n", "title(2>out\n"] {
        assert_eq!(texts(source, "file_descriptor"), ["2"], "{source:?}");
    }
    assert_eq!(command("echo(2>out\n"), ("echo".into(), vec![]));
}

#[test]
fn echo_prints_its_help_for_a_slash_and_a_question_mark() {
    assert_eq!(command("echo/?\n"), ("echo".into(), vec!["/?".into()]));
    assert_eq!(command("echo/x\n"), ("echo".into(), vec!["x".into()]));
}

#[test]
fn echo_signs_in_every_place_of_a_command() {
    for source in [
        "@echo.\n",
        "(echo.)\n",
        "(\n  echo(\n)\n",
        "if x==x echo.\n",
        "if x==x (echo.) else echo.\n",
        "for %%a in (x) do echo(%%a\n",
        "echo.|find \"x\"\n",
        "echo.&echo after\n",
        ">out echo.\n",
        "ECHO.\n",
        "for /f %%a in ('echo.x') do rem\n",
    ] {
        let names = texts(source, "command_name");
        assert!(
            names[0].eq_ignore_ascii_case("echo"),
            "{source:?}: {names:?}"
        );
    }
}

#[test]
fn a_sign_starts_the_first_argument_of_other_internal_commands() {
    for (source, name, arguments) in [
        ("cd..\n", "cd", vec![".."]),
        ("cd\\\n", "cd", vec!["\\"]),
        ("cd..\\..\\src\n", "cd", vec!["..\\..\\src"]),
        ("CD.\n", "CD", vec!["."]),
        ("cd/d c:\\x\n", "cd", vec!["/d", "c:\\x"]),
        ("chdir\\temp\n", "chdir", vec!["\\temp"]),
        ("dir/w\n", "dir", vec!["/w"]),
        ("dir/b/s *.txt\n", "dir", vec!["/b/s", "*.txt"]),
        ("dir..\n", "dir", vec![".."]),
        ("dir\\\n", "dir", vec!["\\"]),
        ("type.\\notes.txt\n", "type", vec![".\\notes.txt"]),
        ("type\\notes.txt\n", "type", vec!["\\notes.txt"]),
        ("del/q x\n", "del", vec!["/q", "x"]),
        ("rd/s/q x\n", "rd", vec!["/s/q", "x"]),
        ("md\\x\n", "md", vec!["\\x"]),
        ("copy/y a b\n", "copy", vec!["/y", "a", "b"]),
        ("exit/b\n", "exit", vec!["/b"]),
        ("exit/b 1\n", "exit", vec!["/b", "1"]),
        ("time/t\n", "time", vec!["/t"]),
        ("start/wait x.exe\n", "start", vec!["/wait", "x.exe"]),
        ("cls.\n", "cls", vec!["."]),
        ("dir/b%x%\n", "dir", vec!["/b%x%"]),
        ("cd..>nul\n", "cd", vec![".."]),
    ] {
        assert_eq!(
            command(source),
            (
                name.to_string(),
                arguments.iter().map(|a| a.to_string()).collect()
            ),
            "{source:?}"
        );
    }
}

#[test]
fn the_name_of_a_program_keeps_its_signs() {
    for name in [
        "python.exe",
        "restore.cmd",
        "tools/intern/run",
        "C:\\x\\y.cmd",
        ".\\build.bat",
        "..\\cd.exe",
        // cmd looks for a program of that name before the internal command.
        "echo.exe",
        "dir.com",
        "CD.BAT",
        "date.exe",
        // The word is longer than the name of the command.
        "cdx..",
        "dirs/w",
        "echoes.txt",
        "cd-tool.exe",
        "echo_x.sh",
        "type2.x",
        // A command that takes no path leaves the folder to the program.
        "start\\run.cmd",
        "path\\to\\tool",
        "date\\x.cmd",
        // A sign that ends no internal command is in the middle of the name.
        "my-tools/run_all",
        "7z/7z",
        "time.exe/t",
        "move.exe+x",
        "user@host.cmd",
        "tool@x\\y",
        "_x/y",
        "a+b/c",
        "http://example.com/x.y",
        "tools:x",
        "x[1]",
    ] {
        let source = format!("{name} a\n");
        assert_eq!(
            command(&source),
            (name.to_string(), vec!["a".to_string()]),
            "{source:?}"
        );
        // One plain word is a leaf, whatever signs it holds.
        assert!(parts(&source, "command_name").is_empty(), "{source:?}");
    }
    // A keyword still ends at the sign.
    assert_eq!(texts("set/a x=1\n", "set_flag"), ["/a"]);
    assert_eq!(texts("if/i a==b set/p x=\n", "if_flag"), ["/i"]);
    assert_eq!(texts("goto:eof\n", "label_name"), ["eof"]);
    assert_eq!(texts("rem/x\n", "rem_comment").len(), 1);
    // The extension must end the word.
    assert_eq!(command("echo.exec x\n").0, "echo");
    assert_eq!(command("echo.exe.x\n").0, "echo");
}

#[test]
fn a_sign_ends_the_keyword_of_goto_call_and_set() {
    for (source, target, arguments) in [
        ("call.\\x.cmd a\n", ".\\x.cmd", vec!["a"]),
        ("call\\x.cmd\n", "\\x.cmd", vec![]),
        ("CALL..\\x.cmd a b\n", "..\\x.cmd", vec!["a", "b"]),
    ] {
        let tree = parse(source);
        let call = tree.root_node().child(0).expect("statement");
        assert_eq!(call.kind(), "call_statement", "{source:?}");
        let found = call.child_by_field_name("target").expect("target");
        assert_eq!(&source[found.byte_range()], target);
        let mut cursor = call.walk();
        let found: Vec<_> = call
            .children_by_field_name("argument", &mut cursor)
            .map(|n| &source[n.byte_range()])
            .collect();
        assert_eq!(found, arguments, "{source:?}");
    }
    for (source, name) in [("goto+x\n", "x"), ("goto.x\n", ".x")] {
        assert_eq!(texts(source, "goto_statement").len(), 1, "{source:?}");
        assert_eq!(texts(source, "label_name"), [name], "{source:?}");
    }
    assert_eq!(texts("set.x=1\n", "variable_name"), [".x"]);
    // cmd runs a program of that name instead.
    for name in ["call.bat", "goto.exe", "set.cmd"] {
        assert_eq!(command(&format!("{name} a\n")).0, name);
    }
}

// ---------------------------------------------------------------------------
// Plain text beside an expansion in a name
// ---------------------------------------------------------------------------

#[test]
fn each_plain_part_of_a_command_name_is_text() {
    for (source, expected) in [
        ("tool%x% a\n", vec![("text", "tool"), ("variable", "%x%")]),
        ("%x%tool a\n", vec![("variable", "%x%"), ("text", "tool")]),
        (
            "bin\\run_%1.exe b\n",
            vec![("text", "bin\\run_"), ("parameter", "%1"), ("text", ".exe")],
        ),
        (
            "a!x!b%%c a\n",
            vec![
                ("text", "a"),
                ("delayed_variable", "!x!"),
                ("text", "b"),
                ("loop_variable", "%%c"),
            ],
        ),
        (
            "a\"b c\"d a\n",
            vec![("text", "a"), ("string", "\"b c\""), ("text", "d")],
        ),
        (
            "a^&b a\n",
            vec![("text", "a"), ("escape_sequence", "^&"), ("text", "b")],
        ),
    ] {
        assert_eq!(
            parts(source, "command_name"),
            pairs(&expected),
            "{source:?}"
        );
    }
    // One plain word is a leaf.
    assert!(parts("tool a\n", "command_name").is_empty());
}

#[test]
fn each_plain_part_of_a_label_name_is_text() {
    for target in ["call :", "goto :", "goto "] {
        for (name, expected) in [
            ("h_%x%", vec![("text", "h_"), ("variable", "%x%")]),
            ("%x%_h", vec![("variable", "%x%"), ("text", "_h")]),
            (
                "a%x%b!y!c",
                vec![
                    ("text", "a"),
                    ("variable", "%x%"),
                    ("text", "b"),
                    ("delayed_variable", "!y!"),
                    ("text", "c"),
                ],
            ),
            (
                "case-%~1.end",
                vec![
                    ("text", "case-"),
                    ("parameter_tilde", "%~1"),
                    ("text", ".end"),
                ],
            ),
            ("%x%", vec![("variable", "%x%")]),
            ("plain", vec![]),
        ] {
            let source = format!("{target}{name}\n");
            assert_eq!(texts(&source, "label_name"), [name], "{source:?}");
            assert_eq!(parts(&source, "label_name"), pairs(&expected), "{source:?}");
        }
    }
}

#[test]
fn plain_text_beside_a_reference_inside_a_delayed_reference() {
    assert_eq!(
        parts("echo !arr_%i%!\n", "variable_name"),
        pairs(&[("text", "arr_"), ("variable", "%i%")])
    );
    assert_eq!(
        parts("set arr_%i%=1\n", "variable_name"),
        pairs(&[("text", "arr_"), ("variable", "%i%")])
    );
    assert_eq!(
        parts("echo !s:a%i%b=c!\n", "substitution_pattern"),
        pairs(&[("text", "a"), ("variable", "%i%"), ("text", "b")])
    );
    assert!(parts("echo !plain!\n", "variable_name").is_empty());
}

#[test]
fn a_reference_that_removes_quotes_has_a_name() {
    for source in ["set \"x=!x:\"=!\"\n", "set \"x=a !x:\"='! b\" & echo y\n"] {
        assert_eq!(texts(source, "variable_name"), ["x", "x"], "{source:?}");
        assert_eq!(texts(source, "substitution_pattern"), ["\""], "{source:?}");
    }
    // The quote in the pattern still counts for the operators after it: three
    // quotes leave the last one open, four do not.
    let source = "set \"x=!x:\"=!\" & echo y\n";
    assert!(texts(source, "command_name").is_empty());
    let source = "set \"x=!x:\"=\"!\" & echo y\n";
    assert_eq!(texts(source, "command_name"), ["echo"]);
    assert_eq!(texts(source, "variable_name"), ["x", "x"]);
}

#[test]
fn the_newline_variable_of_a_macro_has_a_name() {
    let source = "set m=for %%a in (1) do (%\\n%\n  echo %%a%\\n%\n)\necho %\\n%\n";
    assert_eq!(texts(source, "variable_name"), ["m", "\\n", "\\n", "\\n"]);
    assert_eq!(texts(source, "variable"), ["%\\n%", "%\\n%", "%\\n%"]);
    assert_eq!(texts(source, "set_statement").len(), 1);
}

// ---------------------------------------------------------------------------
// FOR /F sets over several lines
// ---------------------------------------------------------------------------

fn set_tree(source: &str) -> String {
    let tree = parse(source);
    let mut nodes = Vec::new();
    find(tree.root_node(), "for_set", &mut nodes);
    assert_eq!(nodes.len(), 1, "{source:?}");
    nodes[0].to_sexp()
}

#[test]
fn a_command_has_one_tree_wherever_its_quotes_stand() {
    for (options, quote) in [("\"delims=\"", "'"), ("\"usebackq delims=\"", "`")] {
        for body in [
            "dir /b",
            "dir /b \"a b\" 2^>nul",
            "dir /b ^| find \"x\"",
            "dir/b ^& echo.x",
            "tool%x% a",
        ] {
            let one = format!("for /f {options} %%c in ({quote}{body}{quote}) do echo %%c\n");
            let expected = set_tree(&one);
            assert!(expected.contains("(for_command"), "{expected}");
            for (open, close) in [
                ("(\n  @", "@\n)"),
                ("(@\n  ", "\n@)"),
                ("(@\n  ", "\n  @)"),
                ("(@\n\n  ", "\n\n@)"),
                ("(@  \n  ", "  \n@  \n)"),
                ("(@", "\n@)"),
                ("(@\n", "@)"),
            ] {
                let open = open.replace('@', quote);
                let close = close.replace('@', quote);
                for end in ["\n", "\r\n"] {
                    let source =
                        format!("for /f {options} %%c in {open}{body}{close} do echo %%c\n")
                            .replace('\n', end);
                    assert_eq!(set_tree(&source), expected, "{source:?}");
                    assert_eq!(
                        texts(&source, "command_name").len(),
                        texts(&one, "command_name").len()
                    );
                }
            }
        }
    }
}

#[test]
fn a_line_break_separates_the_words_of_the_command() {
    let source = "for /f %%a in ('\n  dir\n  /b\n  *.txt\n') do rem\n";
    assert_eq!(texts(source, "command_name"), ["dir"]);
    assert_eq!(texts(source, "argument"), ["/b", "*.txt"]);
    // The break at column 0 is one too.
    let source = "for /f %%a in ('dir\n/b') do rem\n";
    assert_eq!(texts(source, "command_name"), ["dir"]);
    assert_eq!(texts(source, "argument"), ["/b"]);
}

#[test]
fn an_escaped_line_break_in_the_command() {
    // After a blank it separates two words.
    for source in [
        "for /f %%a in ('dir ^\n  /b') do rem\n",
        "for /f %%a in ('dir ^\r\n  /b') do rem\r\n",
    ] {
        assert_eq!(texts(source, "command_name"), ["dir"], "{source:?}");
        assert_eq!(texts(source, "argument"), ["/b"], "{source:?}");
    }
    // Inside a word cmd takes it away.
    for end in ["\n", "\r\n"] {
        let source = format!("for /f %%a in ('di^{end}r /b') do rem\n");
        let escape = format!("^{end}r");
        assert_eq!(
            parts(&source, "command_name"),
            pairs(&[("text", "di"), ("escape_sequence", &escape)])
        );
        let source = format!("for /f %%a in ('di^{end}%x% /b') do rem\n");
        let escape = format!("^{end}");
        assert_eq!(
            parts(&source, "command_name"),
            pairs(&[
                ("text", "di"),
                ("escape_sequence", &escape),
                ("variable", "%x%")
            ])
        );
    }
    // The next word may start in the first column.
    for (source, arguments, redirects) in [
        ("for /f %%a in ('dir ^\n/b') do rem\n", vec!["/b"], vec![]),
        (
            "for /f %%a in ('dir /b ^\n2^>nul') do rem\n",
            vec!["/b", "nul"],
            vec!["2^>nul"],
        ),
    ] {
        assert_eq!(texts(source, "argument"), arguments, "{source:?}");
        assert_eq!(texts(source, "redirect_file"), redirects, "{source:?}");
    }
    // A caret and its line end escape an operator like a caret alone.
    let source = "for /f %%a in ('dir ^\n| find \"x\"') do rem\n";
    assert_eq!(texts(source, "command_name"), ["dir", "find"]);
    // It may stand between the parenthesis and the quote.
    let source = "for /f %%a in (^\n  'dir /b') do rem\n";
    assert_eq!(texts(source, "command_name"), ["dir"]);
}

#[test]
fn an_operator_escaped_for_the_inner_command_line_is_text() {
    for operator in ["|", "&", "<", ">"] {
        let source = format!("for /f %%a in ('echo a ^^^{operator} b') do rem\n");
        assert_eq!(
            texts(&source, "escape_sequence"),
            [format!("^^^{operator}")],
            "{source:?}"
        );
        assert!(texts(&source, "pipeline").is_empty());
        assert!(texts(&source, "redirect_file").is_empty());
    }
    // Each command line takes one level of carets off. Two carets that are left
    // before the operator are one literal caret.
    for carets in [1, 3, 5, 7, 9] {
        let source = format!(
            "for /f %%a in ('echo a {}| find \"a\"') do rem\n",
            "^".repeat(carets)
        );
        assert_eq!(
            texts(&source, "pipeline").len(),
            usize::from(carets % 4 == 1),
            "{source:?}"
        );
    }
}

#[test]
fn a_quote_escaped_for_the_inner_command_line_protects_operators() {
    let source = "for /f %%a in ('tool -c ^\"1..3 ^| x 2^>y^\" 2^>nul') do rem\n";
    assert_eq!(texts(source, "command_name"), ["tool"]);
    assert_eq!(texts(source, "redirect_file"), ["2^>nul"]);
    assert!(texts(source, "pipeline").is_empty());
    let source = "for /f %%a in ('tool -c ^\"1..3^\" ^| find \"x\"') do rem\n";
    assert_eq!(texts(source, "command_name"), ["tool", "find"]);
    // cmd takes off the quotes around the whole command.
    let source = "for /f %%a in ('^\"\"c d\\tool\" a ^| find \"b\"^\"') do rem\n";
    assert_eq!(texts(source, "pipeline").len(), 1);
}

#[test]
fn a_digit_before_an_escaped_redirection_in_a_command() {
    for (command, descriptors) in [
        ("dir 2^>nul", 1),
        ("find \"a\"2^>nul", 1),
        ("dir %x%2^>nul", 1),
        ("echo. 2^>x", 1),
        ("echo(2^>x", 1),
        ("echo.2^>x", 0),
        ("echo:2^>^&1", 0),
        ("echo a2^>x", 0),
        ("echo ^a2^>x", 0),
        ("echo 22^>x", 0),
    ] {
        let source = format!("for /f %%a in ('{command}') do rem\n");
        let tree = parse(&source);
        let mut redirects = Vec::new();
        find(tree.root_node(), "redirect_file", &mut redirects);
        find(tree.root_node(), "redirect_dup", &mut redirects);
        assert_eq!(redirects.len(), 1, "{source:?}");
        assert_eq!(
            usize::from(redirects[0].child_by_field_name("source").is_some()),
            descriptors,
            "{source:?}"
        );
    }
}

#[test]
fn a_reference_in_a_set_may_hold_quotes_and_parentheses() {
    // cmd expands the reference before it looks for the end of the set.
    for command in [
        "dir /b \"%x:\"=%\"",
        "dir /b %x:\"=%",
        "dir /b %ProgramFiles(x86)%",
        "echo %x:)=%",
        "echo %x:'=%",
        "type %1 %~dp0x %* 100%% \"%x%\"",
        // No percent sign follows, so this one is text.
        "echo 100%",
    ] {
        let source = format!("for /f %%a in ('{command}') do rem\necho next\n");
        assert_eq!(
            texts(&source, "for_command"),
            [format!("'{command}'")],
            "{source:?}"
        );
        assert_eq!(texts(&source, "command_name").last().unwrap(), "echo");
    }
}

#[test]
fn a_delayed_reference_may_cross_a_line_of_the_set() {
    for end in ["\n", "\r\n"] {
        for (options, open, close) in [("tokens=1", "'", "'"), ("usebackq", "`", "`")] {
            let command = format!("{open}echo a! ^{end}  b!{close}");
            let source =
                format!("for /f \"{options}\" %%a in ({command}) do rem{end}echo next{end}");
            assert_eq!(texts(&source, "for_command"), [command], "{source:?}");
            assert_eq!(texts(&source, "command_name"), ["echo", "echo"]);
        }
        let string = format!("'one! ^{end}  two!'");
        let source = format!("for /f \"usebackq\" %%a in ({string}) do rem{end}echo next{end}");
        assert_eq!(texts(&source, "for_string"), [string], "{source:?}");
        assert_eq!(texts(&source, "command_name"), ["echo"]);
    }
}

#[test]
fn a_quote_in_a_set_ends_with_its_line() {
    let source = "for /f %%a in ('\n  tool \"a |\n  b\" c\n') do rem\n";
    assert_eq!(texts(source, "command_name"), ["tool"]);
    assert_eq!(texts(source, "string"), ["\"a |", "\" c"]);
}

#[test]
fn a_set_that_no_quote_closes_stays_an_ordinary_set() {
    for source in [
        "for %%a in (\n  'x'\n  y\n) do rem\n",
        "for /f %%a in (\n  'x' y\n) do rem\n",
    ] {
        assert!(texts(source, "for_command").is_empty(), "{source:?}");
        assert!(!texts(source, "for_set").is_empty(), "{source:?}");
    }
}

#[test]
fn useback_is_a_spelling_of_usebackq() {
    // No blank is needed after it.
    for option in [
        "useback",
        "UseBack delims=",
        "delims= usebackq",
        "usebackqdelims=",
        "tokens=1 usebackqskip=2",
    ] {
        let source = format!("for /f \"{option}\" %%a in (`dir /b`) do rem\n");
        assert_eq!(texts(&source, "for_command"), ["`dir /b`"], "{source:?}");
    }
    let source = "for /f \"usebac\" %%a in (`dir /b`) do rem\n";
    assert!(texts(source, "for_command").is_empty());
}

#[test]
fn a_literal_string_over_several_lines() {
    let source = "for /f \"usebackq\" %%a in ('one\ntwo') do rem\n";
    assert_eq!(
        texts(source, "text").first().map(String::as_str),
        Some("one")
    );
    assert!(texts(source, "text").contains(&"two".to_string()));
    assert!(texts(source, "for_command").is_empty());
}

// ---------------------------------------------------------------------------
// Label names
// ---------------------------------------------------------------------------

#[test]
fn a_label_definition_ends_at_the_first_blank() {
    for (source, name, rest) in [
        (":sub\n", "sub", None),
        (":sub  \n", "sub", None),
        (":sub  what it does\n", "sub", Some("what it does")),
        (":sub:comment\n", "sub", Some(":comment")),
        (":sub+x\n", "sub", Some("+x")),
        (":sub & rem x\n", "sub", Some("& rem x")),
        (": sub text\n", "sub", Some("text")),
        (":sub(a) text\n", "sub(a)", Some("text")),
        (":a-b.c_d text\n", "a-b.c_d", Some("text")),
        (":sub text\r\n", "sub", Some("text")),
    ] {
        assert_eq!(texts(source, "label_name"), [name], "{source:?}");
        assert_eq!(
            texts(source, "label_text").first().map(String::as_str),
            rest,
            "{source:?}"
        );
        assert!(texts(source, "colon_comment").is_empty(), "{source:?}");
    }
    // A line without a name is still a comment.
    for source in ["::text\n", ":\n", ":  \n", ":;x\n"] {
        assert!(texts(source, "label_name").is_empty(), "{source:?}");
        assert_eq!(texts(source, "colon_comment").len(), 1, "{source:?}");
    }
}

#[test]
fn a_jump_target_is_its_first_word() {
    for (source, name, rest) in [
        ("goto sub\n", "sub", None),
        ("goto :sub\n", "sub", None),
        ("goto sub what follows\n", "sub", Some("what follows")),
        ("goto :eof & rem x\n", "eof", None),
        ("goto sub:x\n", "sub", Some(":x")),
        ("call :sub:x\n", "sub", Some(":x")),
        ("call :sub+x a\n", "sub", Some("+x")),
        ("call :sub a b\n", "sub", None),
        // cmd skips one plus sign like the colon.
        ("goto +sub\n", "sub", None),
        ("goto + sub\n", "sub", None),
        // It takes the caret away before it looks for the end of the name.
        ("goto sub^ x\n", "sub", Some("^ x")),
        ("goto sub^:x\n", "sub", Some("^:x")),
        ("goto sub^,x\n", "sub", Some("^,x")),
        ("call :sub^:x a\n", "sub", Some("^:x")),
        ("call :sub^ a b\n", "sub", None),
    ] {
        assert_eq!(texts(source, "label_name"), [name], "{source:?}");
        assert_eq!(
            texts(source, "label_text").first().map(String::as_str),
            rest,
            "{source:?}"
        );
    }
    assert_eq!(texts("call :sub+x a\n", "argument"), ["a"]);
    assert_eq!(texts("call :sub^ a b\n", "argument"), ["^ a", "b"]);
}

#[test]
fn a_colon_without_a_name_is_a_target() {
    for source in [
        "goto :\n",
        "goto : \n",
        "goto : & echo x\n",
        "goto : >nul\n",
        "if x==x goto : \n",
        "(goto : )\n",
    ] {
        assert_eq!(texts(source, "goto_statement").len(), 1, "{source:?}");
        assert_eq!(texts(source, "label_reference").len(), 1, "{source:?}");
        assert!(texts(source, "label_name").is_empty(), "{source:?}");
    }
}

#[test]
fn a_reference_after_the_name_of_a_target_keeps_its_node() {
    for (source, references) in [
        ("goto :sub %redirect%\n", vec!["%redirect%"]),
        ("goto sub:a%x%b %y%\n", vec!["%x%", "%y%"]),
        ("goto sub >nul %y%\n", vec!["%y%"]),
        ("goto ::sub %y%\n", vec!["%y%"]),
        ("call :sub:%x% a\n", vec!["%x%"]),
        ("goto sub 100%\n", vec![]),
    ] {
        assert_eq!(texts(source, "variable"), references, "{source:?}");
    }
}

#[test]
fn goto_and_call_need_no_target() {
    for (source, kind) in [
        ("goto\n", "bare_goto"),
        ("call\n", "bare_call"),
        ("(goto)\n", "bare_goto"),
        ("(call )\n", "bare_call"),
        ("(goto) 2>nul\n", "bare_goto"),
        ("call >nul 2>&1\n", "bare_call"),
        ("goto & echo x\n", "bare_goto"),
        ("if x==x call\n", "bare_call"),
        ("(call) & echo x\n", "bare_call"),
    ] {
        assert_eq!(texts(source, kind).len(), 1, "{source:?}");
    }
}

// ---------------------------------------------------------------------------
// Bangs around a double quote
// ---------------------------------------------------------------------------

#[test]
fn a_double_quote_is_not_part_of_a_delayed_name() {
    let source = "if exist \"!a\" md \"!a\"\n";
    assert!(texts(source, "delayed_variable").is_empty());
    assert_eq!(texts(source, "string"), ["\"!a\"", "\"!a\""]);
    assert_eq!(texts(source, "command_name"), ["md"]);
    // A quote after the colon belongs to the pattern or the replacement.
    assert_eq!(
        texts("echo !x:\"a\"=b!\n", "delayed_variable"),
        ["!x:\"a\"=b!"]
    );
    assert_eq!(
        texts("set \"p=!p:\"Q=!\"\n", "delayed_variable"),
        ["!p:\"Q=!"]
    );
}

// ---------------------------------------------------------------------------
// Where a loop variable ends
// ---------------------------------------------------------------------------

#[test]
fn punctuation_after_a_modifier_letter_is_not_the_name_of_a_loop_variable() {
    for (text, variables) in [
        ("%%~nf.out", vec!["%%~nf"]),
        ("%%~A\\shell", vec!["%%~A"]),
        ("%%~dpA\\x", vec!["%%~dpA"]),
        ("%%~fa+%%~fb", vec!["%%~fa", "%%~fb"]),
        ("'%%~fF'", vec!["%%~fF"]),
        ("%%~X:", vec!["%%~X"]),
        ("%%~A_backup.reg", vec!["%%~A"]),
        ("[%%~a]", vec!["%%~a"]),
        ("%%~a;%%~b", vec!["%%~a", "%%~b"]),
        ("\"%%~sf.txt\"", vec!["%%~sf"]),
        // Letters, digits and the usual symbols do name one.
        ("%%~nI.txt", vec!["%%~nI"]),
        ("%%~n1", vec!["%%~n1"]),
        ("%%~n#.xml", vec!["%%~n#"]),
        ("%%~nx#", vec!["%%~nx#"]),
        ("%%~.x", vec!["%%~."]),
        ("%%~$PATH:a.x", vec!["%%~$PATH:a"]),
        ("%%~dp$PATH:#", vec!["%%~dp$PATH:#"]),
    ] {
        let source = format!("echo {text}\n");
        assert_eq!(texts(&source, "loop_variable"), variables, "{source:?}");
    }
}

#[test]
fn a_doubled_percent_sign_before_a_separator_is_literal() {
    for (text, literals, variables) in [
        ("%%ROOT%%\\bin", 1, vec!["%%R"]),
        ("'50%%'", 1, vec![]),
        ("50%%, 60%%;", 2, vec![]),
        ("%%a%%/x", 1, vec!["%%a"]),
        ("100%%: done", 1, vec![]),
        ("%%# %%. %%@ %%_", 0, vec!["%%#", "%%.", "%%@", "%%_"]),
    ] {
        let source = format!("echo {text}\n");
        assert_eq!(
            texts(&source, "percent_literal").len(),
            literals,
            "{source:?}"
        );
        assert_eq!(texts(&source, "loop_variable"), variables, "{source:?}");
    }
    let source = "call echo %%!counter!\n";
    assert_eq!(texts(source, "delayed_variable"), ["!counter!"]);
}

#[test]
fn the_closing_quote_of_a_command_is_no_variable_name() {
    for (body, argument) in [
        ("type %%~f", "%%~f"),
        ("type %%~nxa", "%%~nxa"),
        ("echo 50%%", "50%%"),
        ("echo %%", "%%"),
    ] {
        for (option, quote) in [("", "'"), ("\"usebackq\" ", "`")] {
            let source = format!("for /f {option}%%i in ({quote}{body}{quote}) do rem\n");
            assert_eq!(
                texts(&source, "for_command"),
                [format!("{quote}{body}{quote}")],
                "{source:?}"
            );
            let arguments = texts(&source, "argument");
            assert_eq!(arguments.last().map(String::as_str), Some(argument));
        }
    }
}

// ---------------------------------------------------------------------------
// A closing parenthesis inside a block
// ---------------------------------------------------------------------------

#[test]
fn a_block_ends_at_its_parenthesis_after_a_redirection() {
    for statement in [
        "goto x >nul",
        "goto x text 2>nul",
        "goto \"x y\" >nul 2>&1",
        "goto ::x >nul",
        "call :x >nul",
        "set x=1 >nul",
        "set /p x=ask <nul",
        "set /p x= <nul",
        "set /a x=1 >nul",
        "set ^\"x=1^\" >nul",
        "echo x >nul",
    ] {
        let source = format!("if a==b ({statement}) else (echo y)\n");
        let blocks = [format!("({statement})"), "(echo y)".to_string()];
        assert_eq!(texts(&source, "block"), blocks, "{source:?}");
    }
    // With no block open the parenthesis is text.
    assert_eq!(texts("goto x >nul )\n", "label_text"), [")"]);
    assert_eq!(texts("set x=1 >nul )\n", "set_assignment").len(), 1);
    // ELSE after a command without a block belongs to that command.
    assert_eq!(
        texts("if a==b goto x >nul else echo y\n", "label_text"),
        ["else echo y"]
    );
}

#[test]
fn an_unfinished_command_does_not_leave_its_block_open() {
    for source in ["(echo a >)\necho b\n", "(set /a )\necho b\n"] {
        let tree = parse_any(source);
        let last = tree
            .root_node()
            .child(tree.root_node().child_count() - 1)
            .expect("child");
        assert!(tree.root_node().has_error(), "{source:?}");
        assert_eq!(&source[last.byte_range()], "echo b", "{source:?}");
        assert!(!last.has_error(), "{source:?}");
    }
}

// ---------------------------------------------------------------------------
// Quotes, carets and at signs in a FOR /F set
// ---------------------------------------------------------------------------

/// The kinds of the statements in the command of a set.
fn set_kinds(body: &str) -> Vec<String> {
    let source = format!("for /f %%a in ('{body}') do rem\n");
    let tree = parse(&source);
    let mut out = Vec::new();
    for kind in [
        "pipeline",
        "seq_list",
        "and_list",
        "or_list",
        "redirect_file",
        "redirect_dup",
    ] {
        let mut nodes = Vec::new();
        find(tree.root_node(), kind, &mut nodes);
        out.extend(nodes.iter().map(|n| n.kind().to_string()));
    }
    out
}

#[test]
fn the_first_and_the_last_quote_of_a_command_protect_nothing() {
    for (body, kinds) in [
        ("^\"%GIT%^\" rev-parse HEAD 2^>nul", vec!["redirect_file"]),
        ("^\"%x%^\" a ^| more", vec!["pipeline"]),
        ("^\"%x%^\" \"c d\" ^| more", vec!["pipeline"]),
        ("^\"%x%^\"\n a ^| more", vec!["pipeline"]),
        ("^\"^\"%x%^\" a ^| find ^\"b^\"^\"", vec!["pipeline"]),
        ("^\"a ^| b", vec!["pipeline"]),
        // Between two other quotes the operator is text.
        ("^\"%x%^\" \"c\" ^| more \"d\"", vec![]),
        ("echo ^\"a ^| b^\"", vec![]),
        ("echo ^\"a 2^>b^\" ^& c", vec!["seq_list"]),
    ] {
        assert_eq!(set_kinds(body), kinds, "{body:?}");
    }
}

#[test]
fn a_caret_may_stand_first_in_a_set() {
    for (set, escape, reference) in [
        ("^%x%", "^", "%x%"),
        ("^!x!", "^", "!x!"),
        ("^%%b", "^", "%%b"),
        ("^\n%x%", "^\n", "%x%"),
        (" ^%x% y", "^", "%x%"),
    ] {
        let source = format!("for /f %%a in ({set}) do rem\n");
        assert_eq!(texts(&source, "escape_sequence"), [escape], "{source:?}");
        let argument = parts(&source, "for_set");
        assert_eq!(argument[0].0, "argument", "{source:?}");
        assert_eq!(argument[0].1, format!("{escape}{reference}"));
    }
    // A line break after the caret leaves the quoted form as it is.
    for set in ["^\n'dir /b'", "^\n  'dir /b'", " ^\r\n'dir /b'"] {
        let source = format!("for /f %%a in ({set}) do rem\n");
        assert_eq!(texts(&source, "for_command"), ["'dir /b'"], "{source:?}");
    }
}

#[test]
fn an_at_sign_before_the_command_of_a_set_is_no_part_of_its_name() {
    for (body, name) in [
        ("@dir /b", "dir"),
        ("@echo.x", "echo"),
        ("@ @x.exe", "x.exe"),
    ] {
        let source = format!("for /f %%a in ('{body}') do rem\n");
        assert_eq!(texts(&source, "command_name"), [name], "{source:?}");
        assert_eq!(
            texts(&source, "quiet").len(),
            body.matches('@').count(),
            "{source:?}"
        );
    }
    assert_eq!(set_kinds("@dir ^| more"), ["pipeline"]);
    // Elsewhere it is a character of its word.
    let source = "for /f %%a in ('x@y @z') do rem\n";
    assert_eq!(texts(source, "command_name"), ["x@y"]);
    assert!(texts(source, "quiet").is_empty());
}

#[test]
fn a_digit_first_on_its_line_is_a_descriptor() {
    for body in [
        "echo.\n2^>nul",
        "echo.^\n2^>nul",
        "dir\n2^>nul",
        "\"a\"\r\n2^>nul",
    ] {
        let source = format!("for /f %%a in ('{body}') do rem\n");
        assert_eq!(texts(&source, "file_descriptor"), ["2"], "{source:?}");
    }
    // A fragment right after the first one of its line continues the word.
    let source = "for /f %%a in ('dir\n%%b.txt \"x\"y') do rem\n";
    assert_eq!(texts(source, "argument"), ["%%b.txt", "\"x\"y"]);
}

#[test]
fn a_program_with_an_extension_keeps_it_before_a_caret() {
    for (body, name) in [
        ("echo.exe^>nul", "echo.exe"),
        ("type.exe^|find \"x\"", "type.exe"),
        ("start.exe^&echo x", "start.exe"),
        ("time.exe%x%", "time.exe%x%"),
        ("echo.exec^>nul", "echo"),
    ] {
        let source = format!("for /f %%a in ('{body}') do rem\n");
        assert_eq!(texts(&source, "command_name")[0], name, "{source:?}");
    }
}

// ---------------------------------------------------------------------------
// Other findings
// ---------------------------------------------------------------------------

#[test]
fn text_between_two_literal_bangs_keeps_its_words() {
    let (name, arguments) = command("echo Done! See \"a.txt\" now!\n");
    assert_eq!(name, "echo");
    assert_eq!(arguments, ["Done!", "See", "\"a.txt\"", "now!"]);
    let source = "echo Done! %x% \"a.txt\" ^& now! !y!\n";
    assert_eq!(texts(source, "variable"), ["%x%"]);
    assert_eq!(texts(source, "escape_sequence"), ["^&"]);
    assert_eq!(texts(source, "delayed_variable"), ["!y!"]);
    for source in ["if a! == \"b!\" echo x\n", "if a!==\"b!\" echo x\n"] {
        let operator = pairs(&[("comparison_operator", "==")]);
        assert_eq!(parts(source, "comparison")[1..2], operator, "{source:?}");
    }
}

#[test]
fn a_sign_may_name_the_variable_of_a_loop() {
    for sign in ["[", "]", "!", ":", "/", "\\", "'", "`", "#", "~"] {
        let source = format!("for %%{sign} in (a b) do echo x\n");
        assert_eq!(
            texts(&source, "loop_variable_declaration"),
            [format!("%%{sign}")],
            "{source:?}"
        );
    }
}

#[test]
fn a_nul_is_a_character_of_a_name() {
    assert_eq!(texts(":a\0b\n", "label_name"), ["a\0b"]);
    assert_eq!(texts("run/a[\0 x\n", "command_name"), ["run/a[\0"]);
}

#[test]
fn a_quoted_rest_of_a_label_belongs_to_the_label() {
    let source = "call :foo:\"a b\" c\n";
    assert_eq!(texts(source, "label_name"), ["foo"]);
    assert_eq!(texts(source, "label_text"), [":\"a b\""]);
    assert_eq!(texts(source, "argument"), ["c"]);
}
