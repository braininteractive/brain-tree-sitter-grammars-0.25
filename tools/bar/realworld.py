#!/usr/bin/env python3
"""Parse a large corpus of real source files with the collection's grammars.

For each parser, every corpus file whose name matches the parser's file types
is parsed:

  * with the optimised build of the collection's grammar, and again under
    AddressSanitizer + UBSan (a different build of the same sources: the two
    trees must be identical, and no memory or UB error may occur);
  * optionally with a BASELINE build (another version of the grammar, e.g. the
    crates.io release a consumer uses today) — then every file is compared:
      regression   baseline parses it cleanly, the collection's grammar does not
      fixed        the reverse
      changed      both clean, but the trees differ (kinds, fields or ranges)

Every parse runs with a per-file deadline (cancelled through the runtime's
progress callback); a cancelled parse is reported as a timeout. A crash is
pinned to its file. Nothing from the corpus is copied anywhere: results hold
paths and numbers only, under target/realworld/.

Usage:
  tools/bar/realworld.py --root CORPUS [--files-list LIST] [PARSER_LABEL ...]
      PARSER_LABEL as printed by bar_check.py, e.g. tree-sitter-json or
      tree-sitter-typescript/tsx (default: every parser with a file-type map)
  --baseline LABEL=SRC_DIR   build SRC_DIR (a dir holding parser.c [+ scanner.c])
                             as the baseline for LABEL; repeatable
  --max-files N              sample at most N files per parser (evenly spread)
"""

from __future__ import annotations

import argparse
import collections
import re
import concurrent.futures as cf
import json
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import bar_check as bc  # noqa: E402

OUT = bc.REPO / "target" / "realworld"
CHUNK = 64
DEADLINE_MS = {"rel": 10_000, "asan": 60_000}

# File types per parser, where tree-sitter.json is missing, too broad, or
# ambiguous with another language (".h" goes to both C and C++ on purpose).
FILE_TYPES = {
    "tree-sitter-c": ["c", "h"],
    "tree-sitter-cpp": ["cc", "cpp", "cxx", "c++", "hpp", "hh", "hxx", "h++", "ipp", "tpp", "inl", "h"],
    "tree-sitter-javascript": ["js", "mjs", "cjs", "jsx"],
    "tree-sitter-typescript/typescript": ["ts", "mts", "cts"],
    "tree-sitter-typescript/tsx": ["tsx"],
    "tree-sitter-html": ["html", "htm", "xhtml"],
    "tree-sitter-css": ["css"],
    "tree-sitter-json": ["json", "jsonl.SKIP"],
    "tree-sitter-yaml": ["yml", "yaml"],
    "tree-sitter-bash": ["sh", "bash"],
    "tree-sitter-zsh": ["zsh", "zsh-theme", ".zshrc", ".zshenv", ".zprofile", ".zlogin", ".zlogout"],
    "tree-sitter-java": ["java"],
    "tree-sitter-c-sharp": ["cs", "csx"],
    "tree-sitter-ruby": ["rb", "rake", "gemspec", "ru", "Rakefile", "Gemfile", "Podfile", "Vagrantfile"],
    "tree-sitter-python": ["py", "pyi", "pyw"],
    "tree-sitter-php/php": ["php", "phtml", "php3", "php4", "php5", "phps"],
    "tree-sitter-rust": ["rs"],
    "tree-sitter-go": ["go"],
    "tree-sitter-vue": ["vue"],
    "tree-sitter-toml": ["toml", "Cargo.lock", "Pipfile"],
    "tree-sitter-dockerfile": ["Dockerfile", "dockerfile", "Containerfile"],
    "tree-sitter-kotlin": ["kt", "kts"],
    "tree-sitter-swift": ["swift"],
    "tree-sitter-sql": ["sql"],
    "tree-sitter-dotenv": [".env", ".env.example", ".env.local", ".env.sample", ".env.test", ".env.development",
                           ".env.production"],
    "tree-sitter-md/tree-sitter-markdown": ["md", "markdown"],
    "tree-sitter-lua": ["lua"],
    "tree-sitter-svelte": ["svelte"],
    "tree-sitter-astro": ["astro"],
    "tree-sitter-dart": ["dart"],
    "tree-sitter-zig": ["zig"],
    "tree-sitter-r": ["r", "R"],
    "tree-sitter-nim": ["nim", "nims", "nimble"],
    "tree-sitter-scss": ["scss"],
    "tree-sitter-less": ["less"],
    "tree-sitter-sass": ["sass"],
    "tree-sitter-groovy": ["groovy", "gvy", "gy", "gradle", "Jenkinsfile"],
    "tree-sitter-make": ["mk", "Makefile", "makefile", "GNUmakefile"],
    "tree-sitter-cmake": ["cmake", "CMakeLists.txt"],
    "tree-sitter-proto": ["proto"],
    "tree-sitter-graphql": ["graphql", "graphqls", "gql"],
    "tree-sitter-hcl": ["hcl", "tf", "tfvars", "nomad"],
    "tree-sitter-ini": ["ini", "cfg", "editorconfig", ".editorconfig"],
    "tree-sitter-perl": ["pl", "pm", "t"],
    "tree-sitter-objc": ["m", "mm"],
    "tree-sitter-julia": ["jl"],
    "tree-sitter-fsharp/fsharp": ["fs", "fsx"],
    "tree-sitter-fsharp/fsharp_signature": ["fsi"],
    "tree-sitter-powershell": ["ps1", "psm1", "psd1"],
    "tree-sitter-batch": ["bat", "cmd"],
    "tree-sitter-xml/xml": ["xml", "svg", "xsd", "xsl", "xslt", "rng", "plist", "csproj", "props", "targets",
                            "vcxproj", "nuspec", "resx", "wsdl"],
    "tree-sitter-xml/dtd": ["dtd", "ent"],
    "tree-sitter-fish": ["fish"],
    "tree-sitter-nix": ["nix"],
    "tree-sitter-latex": ["tex", "sty", "cls"],
    "tree-sitter-rst": ["rst"],
    "tree-sitter-gitignore": ["gitignore", ".dockerignore", ".npmignore", ".prettierignore", ".eslintignore"],
    "tree-sitter-gitattributes": ["gitattributes"],
    "tree-sitter-git-config": [".gitconfig", ".gitmodules"],
    "tree-sitter-requirements": ["requirements.txt", "requirements-dev.txt", "requirements-test.txt"],
    "tree-sitter-properties": ["properties"],
    "tree-sitter-go-mod": ["go.mod"],
    "tree-sitter-go-sum": ["go.sum"],
    "tree-sitter-starlark": ["bzl", "star", "BUILD", "BUILD.bazel", "WORKSPACE", "WORKSPACE.bazel"],
    "tree-sitter-just": ["just", "justfile", "Justfile", ".justfile"],
    "tree-sitter-twig": ["twig"],
    "tree-sitter-embedded-template": ["erb", "ejs"],
    "tree-sitter-haml": ["haml"],
    "tree-sitter-pug": ["pug", "jade"],
    "tree-sitter-liquid": ["liquid"],
    "tree-sitter-mustache": ["mustache"],
    "tree-sitter-glimmer": ["hbs", "handlebars"],
    "tree-sitter-json5": ["json5"],
    "tree-sitter-jsonnet": ["jsonnet", "libsonnet"],
    "tree-sitter-thrift": ["thrift"],
    "tree-sitter-prisma": ["prisma"],
    "tree-sitter-cue": ["cue"],
    "tree-sitter-elm": ["elm"],
    "tree-sitter-crystal": ["cr"],
    "tree-sitter-commonlisp": ["lisp", "lsp", "cl", "asd"],
    "tree-sitter-clojure": ["clj", "cljs", "cljc", "edn"],
    "tree-sitter-vim": ["vim", "vimrc", ".vimrc"],
    "tree-sitter-razor": ["razor", "cshtml"],
    "tree-sitter-awk": ["awk"],
    "tree-sitter-typst": ["typ"],
    "tree-sitter-bibtex": ["bib"],
    "tree-sitter-asciidoc/tree-sitter-asciidoc": ["adoc", "asciidoc"],
    "tree-sitter-neon": ["neon"],
    "tree-sitter-rbs": ["rbs"],
    "tree-sitter-vyper": ["vy", "vyi"],
    "tree-sitter-cairo": ["cairo"],
    "tree-sitter-move": ["move"],
    "tree-sitter-ninja": ["ninja"],
    "tree-sitter-dhall": ["dhall"],
    "tree-sitter-freemarker": ["ftl", "ftlh"],
    "tree-sitter-jsp": ["jsp"],
    "tree-sitter-go-template": ["tmpl", "gotmpl", "gohtml"],
    "tree-sitter-elvish": ["elv"],
    "tree-sitter-nu": ["nu"],
    "tree-sitter-jinja2/tree-sitter-jinja": ["j2", "jinja", "jinja2", "sls"],
    "tree-sitter-fortran": ["f90", "f95", "f03", "f08", "f18", "F90", "F95", "F03", "F08"],
    "tree-sitter-prolog": ["pro", "prolog", "P"],
    "tree-sitter-matlab": ["m"],
    "tree-sitter-ada": ["adb", "ads"],
    "tree-sitter-cobol": ["cob", "cbl", "cpy"],
    "tree-sitter-d": ["di"],
    "tree-sitter-abap": ["abap"],
    "tree-sitter-sparql": ["rq", "sparql"],
    "tree-sitter-ragel": ["rl"],
    "tree-sitter-blade": ["blade.php"],
}
# Two languages share these extensions; error rates there mix both languages.
AMBIGUOUS = {"tree-sitter-objc": "m (MATLAB)", "tree-sitter-matlab": "m (Objective-C)",
             "tree-sitter-perl": "pl/t (Prolog, test data)", "tree-sitter-c": "h (C++ headers)",
             "tree-sitter-cpp": "h (C headers)", "tree-sitter-ini": "cfg (other formats)"}


# Some file kinds are recognised by their path: pip requirements and constraints files under any name.
# A constraints file is `constraints.txt` or a `-`/`_` variant (`ci-constraints_py39.txt`); not a TypeScript
# `constraintsX.errors.txt` baseline, and not a documentation page such as Django's docs/**/constraints.txt.
PATH_RULES = {
    "tree-sitter-requirements": re.compile(
        r"(^|/)(requirements/[^/]+\.(txt|in)|[^/]*requirements[^/]*\.(txt|in))$"
        r"|^(?!(.*/)?docs?/)(.*/)?([^/]*[-_])?constraints([-_][^/]*)?\.txt$"),
}


def matches_path(label: str, rel: str, types: list[str]) -> bool:
    """Whether a corpus file (relative path) belongs to a grammar: by name or by path rule."""
    if matches(os.path.basename(rel), types):
        return True
    rule = PATH_RULES.get(label)
    return bool(rule and rule.search(rel))


# File types that are whole file names even though they look like an extension.
LOWER_EXACT = {"makefile", "justfile", "dockerfile", "containerfile", "vimrc"}


# Upper-case file types that are only extensions (`.R`), never whole file names.
EXT_ONLY = {"R"}


def exact_name(t: str) -> bool:
    """A file type matches a whole file name only if it is one: `Makefile`, `go.mod`, `.env`.
    A bare extension (`c`, `go`, `m`) must not match a file that is literally named `c`."""
    return t not in EXT_ONLY and (t[0].isupper() or "." in t or t in LOWER_EXACT)


def matches(name: str, types: list[str]) -> bool:
    for t in types:
        if t.endswith(".SKIP"):
            continue
        if name.endswith("." + t) or (name == t and exact_name(t)):
            return True
        if t == "Jenkinsfile" and name.startswith("Jenkinsfile."):  # Jenkinsfile.release, Jenkinsfile.nightly
            return True
    return False


class Other(bc.Parser):
    """A parser built from sources outside the repository (e.g. a registry crate)."""

    def __init__(self, tag: str, src: Path, symbol: str):
        super().__init__(symbol[len("tree_sitter_"):], symbol, src, None, src.parent)
        self.tag = tag

    @property
    def label(self) -> str:  # used for the build dir name
        return f"baseline/{self.tag}"


def build_other(label: str, src: Path, rt, rt_objs):
    m = bc.re.findall(r"TSLanguage \*(tree_sitter_\w+)\(void\)", bc.tail(src / "parser.c"))
    if not m:
        sys.exit(f"no language function in {src}/parser.c")
    o = Other(label.replace("/", "__"), src, m[-1])
    bins = bc.build_parser(o, rt, rt_objs)
    if "error" in bins:
        sys.exit(f"baseline build failed for {label}: {bins['error']}")
    return bins


def run_batch(exe: Path, files: list[str], deadline_ms: int) -> list[dict]:
    """Parse files in one process; if it dies, pin the crash on the file and go on."""
    results: list[dict] = []
    todo = list(files)
    while todo:
        # The per-file deadline is enforced inside the runtime; this outer timeout only
        # catches a scanner that never returns control to it (an infinite loop).
        try:
            res = subprocess.run([exe, "batch", str(deadline_ms)], input="\n".join(todo) + "\n",
                                 capture_output=True, text=True, errors="replace",
                                 timeout=len(todo) * deadline_ms / 1000 + 120,
                                 env={**os.environ, "ASAN_OPTIONS": "detect_leaks=0",
                                      "UBSAN_OPTIONS": "print_stacktrace=0"})
            stdout, stderr, code, hung = res.stdout, res.stderr, res.returncode, False
        except subprocess.TimeoutExpired as e:
            dec = (lambda b: b.decode("utf-8", "replace") if isinstance(b, bytes) else (b or ""))
            stdout, stderr, code, hung = dec(e.stdout), dec(e.stderr), -9, True
        lines = [json.loads(l) for l in stdout.splitlines() if l.startswith("{")]
        san = [l for l in stderr.splitlines() if bc.SANITIZER.search(l)]
        if hung:
            results += lines
            results.append({"status": "hang", "detail": "scanner never returned to the runtime"})
            todo = todo[len(lines) + 1:]
            continue
        if code == 0 and len(lines) == len(todo):
            if san:  # UBSan reports without aborting: find the culprit file(s) one by one
                for line, f in zip(lines, todo):
                    single = subprocess.run([exe, "stats", f], capture_output=True, text=True, errors="replace")
                    hits = [l for l in single.stderr.splitlines() if bc.SANITIZER.search(l)]
                    if hits:
                        line["status"] = "sanitizer"
                        line["detail"] = hits[0][:300]
            results += lines
            return results
        results += lines
        crashed = todo[len(lines)]
        detail = (san[0] if san else f"exit {code}")[:300]
        results.append({"status": "crash" if not san else "sanitizer", "detail": detail})
        todo = todo[len(lines) + 1:]
    return results


def parse_all(exe: Path, files: list[str], deadline_ms: int, jobs: int) -> list[dict]:
    chunks = [files[i:i + CHUNK] for i in range(0, len(files), CHUNK)]
    with cf.ThreadPoolExecutor(max_workers=jobs) as pool:
        parts = list(pool.map(lambda c: run_batch(exe, c, deadline_ms), chunks))
    out = [r for part in parts for r in part]
    assert len(out) == len(files), (len(out), len(files))
    return out


def kinds(exe: Path, f: str) -> collections.Counter:
    res = subprocess.run([exe, "nodes", f], capture_output=True, text=True, errors="replace", timeout=120)
    return collections.Counter(l.split("\t")[0] for l in res.stdout.splitlines() if l)


def first_error(exe: Path, f: str) -> str:
    res = subprocess.run([exe, "errors", f], capture_output=True, text=True, errors="replace", timeout=120)
    line = res.stdout.splitlines()[0] if res.stdout else ""
    if not line:
        return ""
    f = line.split("\t")
    if len(f) >= 8:  # the first token the ERROR skipped is the useful position
        return f"{f[0]} at {f[3]}:{f[4]}, first skipped `{f[7]}` at {f[5]}:{f[6]}"
    return f"{f[0]} at {f[3]}:{f[4]}"


FIXTURE_PATH = re.compile(
    r"(^|/)(fixtures?|testdata|invalids?|fail(ing|ures?)?|malformed|bad|negative|reject(ed)?|broken|"
    r"syntax[-_]?errors?|parse[-_]?errors?|error[-_]?recovery|expected[-_]?errors?)([/_.-]|$)", re.I)
TEMPLATE_MARKERS = (b"{{", b"{%", b"<%", b"{#")
# JSONTestSuite "must reject" files (n_*.json), also shipped as Erlang/OTP json_SUITE_data
JSON_MUST_REJECT = re.compile(r"(^|/)(JSONTestSuite/test_parsing|json_SUITE_data)/n_[^/]*\.json$")
# template sources named after their output (Quarkus `X.tpl.qute.kt`, Go text/template `templates/x.templ.go`),
# and anything under a path with a `{{placeholder}}` (cookiecutter and copier project templates)
TEMPLATE_PATH = re.compile(r"\{\{|\.(tpl|qute)\.[^/]*$|\.blade\.php$|(^|/)templates?/(.*/)?[^/]*\.templ\.go$", re.I)
MERGE_CONFLICT = re.compile(rb"^<{7} \S", re.M)  # an unresolved git merge: not valid in any language
C_TRACEPOINT = re.compile(rb"^\s*(TRACE_EVENT|DECLARE_EVENT_CLASS|DEFINE_EVENT|TRACE_EVENT_CONDITION|TRACE_EVENT_FN)\s*\(|"
                          rb"^#\s*define\s+TRACE_SYSTEM\b", re.M)
C_ASM_HEADER = re.compile(rb"^\s*\.(macro|endm|globl|global|section|long|quad|align|type|size)\b(?!.*\\$)", re.M)
C_OBJC = re.compile(rb"^\s*@(interface|implementation|protocol|end|property|class)\b|^\s*#import\b"
                    rb"|\[\[NS[A-Z][A-Za-z]+\s+[a-z]\w*|@(available|selector)\s*\(|@autoreleasepool\b", re.M)  # ObjC(++) message sends too
C_PLACEHOLDER_TEMPLATE = re.compile(rb"%%[A-Za-z_]\w*%%")  # project-template placeholders (e.g. JUCE Projucer)
KOTLIN_FIXTURE_PATH = re.compile(r"/(commonTest/data|test/resources|compose-compiler-integration/testcases)/")
KOTLIN_DIAGNOSTIC_MARKUP = re.compile(rb"<!([A-Z_]+(\([^)]*\))?(, *)?)+!>|^// FILE: ", re.M)
KOTLIN_TEMPLATE_PATH = re.compile(r"/(templates|test-projects|testProject)/")
# configs in brace blocks, not INI: BIRD `protocol bgp x {`, GRUB `menuentry '...' {`, JAAS `Name { ... };`
INI_BRACE_OPEN = re.compile(rb"^[^\n=;#\[]*\{[ \t]*\r?$", re.M)
INI_BRACE_CLOSE = re.compile(rb"^[ \t]*\};?[ \t]*\r?$", re.M)
INI_OTHER_PATH = re.compile(r"(^|/)src/table/settings/[^/]*\.ini$")  # OpenTTD settings tables: C++ in [pre-amble]
# not CSS in a .css file: `${x}` placeholders (Velocity, JS templates) or Jekyll front matter (also .scss)
CSS_TEMPLATE = re.compile(rb"\$\{|\A---[ \t]*\r?\n")
# Sass written in a .css file: a `$variable` as a value, or `&-suffix`/`&div` (CSS nesting takes `&` alone)
CSS_SASS_ONLY = re.compile(rb":[ \t]*\$[\w-]|&[\w-]")
SCSS_LESS_IMPORT = re.compile(rb"@import\s*\((less|css|reference|inline|once|multiple|optional)\b")  # Less only
# not bash in a .sh file: other interpreters' shebangs or polyglot preambles, `#!upstart`, bats tests, zsh flags
SH_OTHER = re.compile(rb"\A#![^\n]*\b(php|ruby|scala|tclsh|wish|python[0-9.]*|perl|node|upstart)\b|^\s*exec\s+(wish|tclsh|scala)\b|"
                      rb"^<\?php|^@test\s|\$\{\(", re.M)
# templates: ERB `<%`, Go/Helm/Twig `{{ x }}`, Maven filtering `${a.b}` (bash names have no dots), `<your_value>`
SH_TEMPLATE = re.compile(rb"<%|\{\{[ .-]|\$\{[A-Za-z_][\w-]*\.[\w.-]+\}|<your[_-][\w-]+>")
# not the Sass dart-sass reads in a .sass file: Ruby Sass property syntax `:name value` and Sass 2 `!var = x`,
# or SCSS (lines ending in `{`)
SASS_RUBY_DIALECT = re.compile(rb"^[ \t]+:[a-z-]+[ \t]+\S|^[ \t]*![a-z_]\w*[ \t]*\|?\|?=", re.M)
SASS_SCSS_BRACES = re.compile(rb"\{[ \t]*\r?$", re.M)
# .bat/.cmd that are not cmd scripts: OS/2 REXX or IBM i CL (start with a /* comment); batch+WSF hybrids
CMD_OTHER = re.compile(rb"\A\s*/\*")
CMD_WSF_HYBRID = re.compile(rb"<job\b|<package>|----- Begin wsf script", re.I)
# PowerShell templates (Ansible win_psmodule, FreeMarker) and deliberate syntax-error tests
PS_TEMPLATE = re.compile(rb"\[#ftl\]|\$\{attribute\[")
PS_TEMPLATE_PATH = re.compile(r"(^|/)win_psmodule/files/module/template\.ps[^/]*$")
PS_SYNTAX_ERROR_TEST = re.compile(r"_syntax_error\.ps1$")
FISH_ERROR_TEST = re.compile(rb"^#CHECKERR", re.M)  # fish's error-message tests
# Elvish documentation stubs and Lua template leftovers named .elv
ELVISH_DOC_STUB = re.compile(r"\.d\.elv$")
ELVISH_LUA = re.compile(rb"\b(describe|require)\(")
# SQL dialects: Oracle scripts named after Oracle (e.g. jsr352-oracle.sql) are PL/SQL; for T-SQL, files under a
# postgres/ directory are PostgreSQL and files with backtick identifiers are MySQL
SQL_ORACLE_PATH = re.compile(r"(?i)(^|/)[^/]*oracle[^/]*\.sql$")
# H2 database test scripts: statements followed by `> ok`, `> rows: 1`, `> exception ...` result lines
SQL_H2_TEST_SCRIPT = re.compile(rb"^(>{1,2} (ok|rows(?: \(ordered\))?:|update count:|exception\b)|>> \S)", re.M)
# Objective-C grammar: MATLAB/Octave `.m` files, and Objective-C++ in a `.m` (`.mm` always is). Not
# CPP_MARKERS: its `::` also matches plain Objective-C.
OBJC_MATLAB = re.compile(rb"\A(?:\s*\n)*[ \t]*(?:%|function\b)")
OBJC_CPP = re.compile(rb"^\s*(using\s+namespace\b|namespace\s+\w*\s*\{|template\s*<|"
                      rb"#include\s*<(iostream|string|vector|memory|map|sstream)>)|\bstd::", re.M)
TSQL_POSTGRES_PATH = re.compile(r"(^|/)postgres(ql)?/")
TSQL_MYSQL_BACKTICK = re.compile(rb"`[^`\n]+`")
CAIRO0 = re.compile(rb"^%(lang|builtins)\b|^from starkware\.\S+ import\b", re.M)  # Cairo 0, not Cairo 1+
PROTO_MAKEFILE = re.compile(r"(^|/)(Makefile|mkfile)\.proto$")  # make/mk files named after their protobuf target
# a JavaScript module named .graphql (GraphQL has no `import ... from`, `export const`, `module.exports`)
GRAPHQL_JS_MODULE = re.compile(rb"^\s*(import\s[^\n]*\sfrom\s|export\s+(default|const|let|var|function)\b)|"
                               rb"\bmodule\.exports\s*=", re.M)
# go-jsonnet test-suite programs that must fail to parse, also copied into sjsonnet's go_test_suite
JSONNET_NEGATIVE = re.compile(r"(^|/)(error\.parse\.[^/]*|go_test_suite/.*)$")
# Possessive `*+`: a skipped comment is never given back, so leading comments cannot backtrack exponentially.
C_FRAGMENT = re.compile(rb"\A(?:\s|//[^\n]*\n|/\*.*?\*/)*+(?:[{},.\[]|\.\.\.)", re.S)
CPP_MARKERS = re.compile(rb"^\s*(class|namespace|template\s*<|public:|private:|protected:|using\s+namespace)\b|::", re.M)
TEMPLATE_LANGS = {"tree-sitter-html", "tree-sitter-css", "tree-sitter-scss", "tree-sitter-less", "tree-sitter-sass",
                  "tree-sitter-yaml", "tree-sitter-json", "tree-sitter-toml", "tree-sitter-dockerfile",
                  "tree-sitter-md/tree-sitter-markdown"}
# Perl `.t` files that are not Perl: Hygen templates, cram tests, shell scripts
PERL_T_HYGEN = re.compile(rb"\A---\r?\n(?:[\w-]+:.*\r?\n)*?to:")
PERL_T_CRAM = re.compile(rb"^  \$ \S", re.M)
PERL_MARKER = re.compile(rb"\buse\s+(strict|warnings|lib)\b|\bTest::|\A#!.*\bperl\b")
PERL_T_SHELL = re.compile(rb"\A#!\s*(/usr)?/bin/(env\s+)?(ba|da|z|k)?sh\b")
# `.pro` files that are not Prolog: ProGuard rules and indent profiles (options starting with `-`),
# qmake projects (`QT += …`, `SOURCES = …` at the start of a line)
PRO_NOT_PROLOG = re.compile(rb"^[ \t]*-[a-zA-Z]|^(QT|TEMPLATE|TARGET|CONFIG|SOURCES|HEADERS|FORMS|INCLUDEPATH|LIBS|"
                            rb"DEFINES|RESOURCES|SUBDIRS|DESTDIR)[ \t]*[+\-*]?=", re.M)
# `.m` files that are Objective-C, not MATLAB
MATLAB_OBJC = re.compile(rb"^[ \t]*(#[ \t]*(import|include)\b|@(import|interface|implementation|end|protocol)\b)", re.M)
XML_DECL_ENCODING = re.compile(rb"\A\s*<\?xml[^>]*encoding=[\"']([\w.:-]+)", re.I)
CL_OPENCL = re.compile(rb"__kernel\b|^[ \t]*#[ \t]*(pragma|define|include)\b", re.M)
ADOC_FREEMARKER = re.compile(rb"^[ \t]*(<#(macro|list|if|assign)\b|</#)", re.M)
ADOC_JBAKE = re.compile(rb"\A(?:[\w.-]+=.*\r?\n)+~~~~~~\r?\n")
MUSTACHE_HANDLEBARS = re.compile(rb"\{\{~|~\}\}|\{\{else\}\}")
ELM_MAIL = re.compile(rb"\A(?:(?:From|Date|Message-ID|To|Subject|Received|Return-Path|MIME-Version):[^\n]*\r?\n)+", re.I)
GLIMMER_OTHER_OUTPUT = re.compile(r"\.(js|mjs|cjs|ts|json|css|scss|html|md|txt|yml|yaml)\.hbs$")
MATLAB_OCTAVE = re.compile(rb"^[ \t]*(endif|endfor|endwhile|endfunction|end_try_catch|end_unwind_protect)\b", re.M)


# `{%` inside a start tag but outside its quoted attribute values (`<input {% if x %}checked{% endif %}>`).
XML_TAG_TEMPLATE = re.compile(rb"<[A-Za-z][^<>\"']*(?:(?:\"[^\"]*\"|'[^']*')[^<>\"']*)*\{%")

INVALID_LIST = Path(__file__).resolve().parents[2] / "target" / "realworld" / "invalid-inputs.tsv"
_invalid: dict[tuple[str, str], str] | None = None


def listed_invalid(label: str, path: str) -> str | None:
    """Files checked by hand (or by the language's reference parser) and found not valid
    for the language: label<TAB>path<TAB>reason lines in a local, git-ignored list."""
    global _invalid
    if _invalid is None:
        # Built whole before it is published: categorize runs in worker threads, which must
        # never see a partly filled list (they would report listed files as grammar suspects).
        listed: dict[tuple[str, str], str] = {}
        if INVALID_LIST.exists():
            for line in INVALID_LIST.read_text(errors="replace").splitlines():
                f = line.split("\t")
                if len(f) >= 2 and not line.startswith("#"):
                    listed[(f[0], f[1].removeprefix("./"))] = f[2] if len(f) > 2 else ""
        _invalid = listed
    return _invalid.get((label, path.removeprefix("./")))


def categorize(label: str, path: str, data: bytes) -> str:
    """Guess whether a file's errors can be the grammar's fault.

    Anything but "grammar?" is a cause outside the grammar: the file is not
    valid input for it. The categories are heuristics; they are reported, never
    used to hide a file from the regression comparison.
    """
    head = data[:4096]
    if head.startswith((b"\xff\xfe", b"\xfe\xff")) or b"\0" in data:  # tree-sitter lexes NUL as end of input
        return "encoding"
    if FIXTURE_PATH.search(path) or JSON_MUST_REJECT.search(path):
        return "fixture"
    if listed_invalid(label, path) is not None:
        return "invalid"
    if data.startswith(b"version https://git-lfs.github.com/spec/"):
        return "other-format"  # a Git LFS pointer, not the file itself
    if label in TEMPLATE_LANGS and any(m in data for m in TEMPLATE_MARKERS):
        return "template"
    if TEMPLATE_PATH.search(path) or "/archetype-resources/" in path:
        return "template"  # (Maven archetype resources are Velocity templates)
    if MERGE_CONFLICT.search(data):
        return "invalid"
    if label.startswith("tree-sitter-php") and data.lstrip().startswith(b"<?hh"):
        return "other-format"  # Hack
    if label == "tree-sitter-ini" and (INI_OTHER_PATH.search(path) or
                                       (INI_BRACE_OPEN.search(data) and INI_BRACE_CLOSE.search(data))):
        return "other-format"
    if label == "tree-sitter-ini" and not re.search(rb"^\s*\[[^\]\n]+\]\s*$", data, re.M) and \
            not re.search(rb"^\s*[^#;\s\[][^=:\n]*[=:]", data, re.M):
        return "other-format"  # .cfg/.ini that is neither sections nor key = value (grub menus, device dumps)
    if label == "tree-sitter-latex" and path.endswith(".cls") and b"\\" not in data:
        return "other-format"  # Salesforce Apex classes share .cls with LaTeX document classes
    if label == "tree-sitter-cmake" and (path.endswith((".h.cmake", ".pc.cmake", ".in.cmake", ".cmake.in"))
                                         or re.search(rb"@[A-Za-z_][A-Za-z0-9_]*@", data)):
        return "template"  # configure_file() input, not CMake code
    if label == "tree-sitter-c" and path.endswith(".h") and CPP_MARKERS.search(data):
        return "c++-header"
    if label in ("tree-sitter-c", "tree-sitter-cpp"):
        if C_TRACEPOINT.search(data):
            return "other-format"  # Linux tracepoint headers: TRACE_EVENT() bodies are macro DSL, not C
        if C_ASM_HEADER.search(data):
            return "other-format"  # assembler included by .S files
        if label == "tree-sitter-cpp" and C_OBJC.search(data):
            return "other-format"  # Objective-C(++)
        if "/Templates/" in path and C_PLACEHOLDER_TEMPLATE.search(data):
            return "template"  # code generator templates with %%name%% placeholders
        if C_FRAGMENT.match(data):
            return "fragment"  # starts mid-construct: a snippet included or pasted into another file
    if label == "tree-sitter-kotlin":
        if KOTLIN_FIXTURE_PATH.search(path) or KOTLIN_DIAGNOSTIC_MARKUP.search(data):
            return "fixture"  # compiler test data: `<!ERROR!>` diagnostics markup, `// FILE:` multi-file tests
        if KOTLIN_TEMPLATE_PATH.search(path):
            return "template"  # project generators with `<placeholder>` text
    if label == "tree-sitter-bash" and SH_OTHER.search(data):
        return "other-format"
    if label in ("tree-sitter-bash", "tree-sitter-zsh") and SH_TEMPLATE.search(data):
        return "template"
    if label == "tree-sitter-prolog" and path.endswith(".pro") and (
            PRO_NOT_PROLOG.search(data) or "proguard" in path.lower()
            or all(l.lstrip().startswith(b"#") for l in data.splitlines() if l.strip())):
        return "other-format"  # ProGuard rules, indent profiles, qmake projects
    if label == "tree-sitter-matlab" and MATLAB_OBJC.search(data):
        return "other-format"  # Objective-C
    if label == "tree-sitter-d" and data.lstrip().startswith(b"<"):
        return "other-format"  # `.di` diagram files in XML (Eclipse Papyrus), not D interface files
    if label == "tree-sitter-perl" and path.endswith(".t"):
        if "/_templates/" in path or PERL_T_HYGEN.match(data):
            return "template"  # Hygen generator templates
        if (PERL_T_CRAM.search(data) and not PERL_MARKER.search(data)) or PERL_T_SHELL.match(data):
            return "other-format"  # cram tests, shell scripts
    if label == "tree-sitter-objc" and (path.endswith(".mm") or OBJC_CPP.search(data)):
        return "other-format"  # Objective-C++: C++ syntax, which the C-based grammar does not parse
    if label == "tree-sitter-objc" and path.endswith(".m") and OBJC_MATLAB.match(data):
        return "other-format"  # MATLAB/Octave
    if label in ("tree-sitter-xml/xml", "tree-sitter-xml/dtd"):
        m = XML_DECL_ENCODING.search(data)
        if m and not re.match(rb"(?i)utf-?(8|16)", m.group(1)):
            try:
                data.decode("utf-8")
                ok = b"\x1b" not in data
            except UnicodeDecodeError:
                ok = False
            if not ok:
                return "encoding"  # Shift_JIS, EUC-JP, ISO-2022-JP, …: tree-sitter reads UTF-8 only
    if label == "tree-sitter-commonlisp" and path.endswith(".cl") and CL_OPENCL.search(data):
        return "other-format"  # OpenCL kernels
    if label.startswith("tree-sitter-asciidoc") and ADOC_FREEMARKER.search(data):
        return "template"  # FreeMarker
    if label.startswith("tree-sitter-asciidoc") and ADOC_JBAKE.match(data):
        return "template"  # JBake page header
    if label == "tree-sitter-mustache" and MUSTACHE_HANDLEBARS.search(data):
        return "other-format"  # Handlebars (`{{~`, `{{else}}`), not Mustache
    if label == "tree-sitter-elm" and ELM_MAIL.match(data):
        return "other-format"  # e-mail messages (mail test data), not Elm
    if label == "tree-sitter-glimmer" and GLIMMER_OTHER_OUTPUT.search(path):
        return "template"  # a Handlebars template producing another language
    if label == "tree-sitter-matlab" and MATLAB_OCTAVE.search(data):
        return "other-format"  # Octave-only syntax; the grammar is MATLAB
    if label == "tree-sitter-xml/xml" and not data.strip():
        return "invalid"  # empty: xmllint says "Document is empty"
    if label == "tree-sitter-xml/xml" and re.match(rb"---[ \t]*\r?\n", data):
        return "template"  # Jekyll front matter
    if label == "tree-sitter-xml/xml" and XML_TAG_TEMPLATE.search(data):
        return "template"  # Liquid/Jinja `{% %}` between the attributes of a tag
    if label == "tree-sitter-xml/xml" and path.endswith(".plist") and \
            (data.startswith(b"bplist") or not data.lstrip().startswith(b"<")):
        return "other-format"  # binary or OpenStep property list
    if label == "tree-sitter-hcl" and "github.com/hashicorp/hcl/" in path and "/v2/" not in path:
        return "other-format"  # HCL 1 test data: its `${}` contents are not HCL 2
    if label == "tree-sitter-sass" and (SASS_RUBY_DIALECT.search(data) or SASS_SCSS_BRACES.search(data)):
        return "other-format"
    if label == "tree-sitter-batch" and (CMD_OTHER.match(data) or CMD_WSF_HYBRID.search(data)):
        return "other-format"
    if label == "tree-sitter-powershell":
        if PS_SYNTAX_ERROR_TEST.search(path):
            return "fixture"
        if PS_TEMPLATE_PATH.search(path) or PS_TEMPLATE.search(data):
            return "template"
    if label == "tree-sitter-fish" and FISH_ERROR_TEST.search(data):
        return "fixture"
    if label == "tree-sitter-elvish" and (ELVISH_DOC_STUB.search(path) or ELVISH_LUA.search(data)):
        return "other-format"
    if label == "tree-sitter-sql" and SQL_ORACLE_PATH.search(path):
        return "other-format"
    if label == "tree-sitter-sql" and SQL_H2_TEST_SCRIPT.search(data):
        return "other-format"  # H2 test scripts: SQL with `> ok` / `> rows: 1` result lines
    if label == "tree-sitter-tsql" and (TSQL_POSTGRES_PATH.search(path) or TSQL_MYSQL_BACKTICK.search(data)):
        return "other-format"
    if label == "tree-sitter-cairo" and CAIRO0.search(data):
        return "other-format"
    if label == "tree-sitter-proto" and PROTO_MAKEFILE.search(path):
        return "other-format"
    if label == "tree-sitter-graphql" and GRAPHQL_JS_MODULE.search(data):
        return "other-format"
    if label == "tree-sitter-jsonnet" and JSONNET_NEGATIVE.search(path):
        return "fixture"
    if label == "tree-sitter-cue" and re.search(r"(^|/)layouts/", path):
        return "template"  # Hugo layouts that render CUE
    if label in ("tree-sitter-javascript",) and (b"@flow" in head or b"@noflow" in head):
        return "flow"
    if label in ("tree-sitter-css", "tree-sitter-scss") and CSS_TEMPLATE.search(data):
        return "template"
    if label == "tree-sitter-css" and CSS_SASS_ONLY.search(data):
        return "scss/less"
    if label == "tree-sitter-scss" and SCSS_LESS_IMPORT.search(data):
        return "other-format"
    if label == "tree-sitter-css" and re.search(rb"^\s*(@include|@mixin|@extend|\$[\w-]+\s*:|@[\w-]+\s*:)", data, re.M):
        return "scss/less"
    return "grammar?"


def error_info(exe: Path, f: str) -> tuple[str, int, int]:
    res = subprocess.run([exe, "errors", f], capture_output=True, text=True, errors="replace", timeout=120)
    line = res.stdout.splitlines()[0] if res.stdout else ""
    if not line:
        return "", 0, 0
    f = line.split("\t")
    if len(f) >= 8:  # report where the parser actually skipped a token
        return f"{f[0]} (skips `{f[7]}`)", int(f[5]), int(f[6])
    return f[0], int(f[3]), int(f[4])


def dump_errors(label: str, exe: Path, files: list[str], abs_files: list[str], rows: list[dict],
                out: Path, jobs: int) -> collections.Counter:
    """Write one TSV line per file with errors; return the category counts."""
    todo = [i for i, r in enumerate(rows) if r.get("status") == "ok" and r["has_error"]]

    def one(i: int) -> str:
        kind, row, col = error_info(exe, abs_files[i])
        data = open(abs_files[i], "rb").read()
        cat = categorize(label, files[i], data)
        lines = data.split(b"\n")
        text = lines[row - 1].decode("utf-8", "replace").strip()[:160] if 0 < row <= len(lines) else ""
        err = rows[i]["errors"] + rows[i]["missing"]
        return f"{cat}\t{err}\t{kind}\t{row}:{col}\t{files[i]}\t{text.replace(chr(9), ' ')}"

    with cf.ThreadPoolExecutor(max_workers=jobs) as pool:
        lines = list(pool.map(one, todo))
    lines.sort(key=lambda l: (l.split("\t")[0] != "grammar?", -int(l.split("\t")[1])))
    out.write_text("category\terror_nodes\tfirst_error\tat\tfile\tline\n" + "\n".join(lines) + "\n")
    return collections.Counter(l.split("\t")[0] for l in lines)


def summarize(rows: list[dict]) -> dict:
    ok = [r for r in rows if r.get("status") == "ok"]
    total_bytes = sum(r.get("bytes", 0) for r in ok)
    total_ms = sum(r.get("ms", 0) for r in ok)
    nodes = sum(r.get("nodes", 0) for r in ok)
    errs = sum(r.get("errors", 0) + r.get("missing", 0) for r in ok)
    return {
        "files": len(rows),
        "parsed": len(ok),
        "bytes": total_bytes,
        "mb_per_s": round(total_bytes / 1e6 / (total_ms / 1e3), 2) if total_ms else None,
        "clean": sum(1 for r in ok if not r["has_error"]),
        "with_errors": sum(1 for r in ok if r["has_error"]),
        "error_node_pct": round(100 * errs / nodes, 3) if nodes else 0.0,
        "error_nodes": errs,
        "timeouts": sum(1 for r in rows if r.get("status") == "timeout"),
        "crashes": sum(1 for r in rows if r.get("status") == "crash"),
        "hangs": sum(1 for r in rows if r.get("status") == "hang"),
        "sanitizer": sum(1 for r in rows if r.get("status") == "sanitizer"),
        "unreadable": sum(1 for r in rows if r.get("status") == "unreadable"),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("labels", nargs="*")
    ap.add_argument("--root", required=True, type=Path)
    ap.add_argument("--files-list", type=Path, help="file of paths relative to --root (default: walk --root)")
    ap.add_argument("--baseline", action="append", default=[], metavar="LABEL=SRC_DIR")
    ap.add_argument("--max-files", type=int, default=20_000)
    ap.add_argument("--types", action="append", default=[], metavar="LABEL=EXT[,EXT...]",
                    help="override the file types of a parser for this run (e.g. a Prolog corpus using .pl)")
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 4) - 2))
    ap.add_argument("--no-asan", action="store_true")
    ap.add_argument("--dump-errors", action="store_true",
                    help="write target/realworld/<label>.errors.tsv: every file with errors, its first error, "
                         "the source line, and a cause category")
    ap.add_argument("--runtime")
    args = ap.parse_args()

    root = args.root.resolve()
    if args.files_list:
        all_files = [l.rstrip("\n").removeprefix("./") for l in open(args.files_list, errors="replace")]
    else:
        all_files = [str(p.relative_to(root)) for p in root.rglob("*") if p.is_file() and ".git" not in p.parts]
    baselines = dict(b.split("=", 1) for b in args.baseline)
    for t in args.types:
        label, exts = t.split("=", 1)
        FILE_TYPES[label] = [e.strip().lstrip(".") for e in exts.split(",") if e.strip()]

    parsers = {p.label: p for p in bc.discover(sorted(bc.REPO.glob("tree-sitter-*")))}
    labels = args.labels or [l for l in FILE_TYPES if l in parsers]
    missing = [l for l in labels if l not in parsers]
    if missing:
        sys.exit(f"unknown parser labels: {missing}")
    unused = [b for b in baselines if b not in labels]
    if unused:
        sys.exit(f"--baseline label(s) {unused} match no parser being run {labels}; "
                 "use the parser label, e.g. --baseline tree-sitter-bash=SRC_DIR")

    rt = bc.runtime_dir(args.runtime)
    bc.BUILD.mkdir(parents=True, exist_ok=True)
    rt_objs = bc.build_runtime(rt)
    OUT.mkdir(parents=True, exist_ok=True)
    summary = {}

    out_suffix = os.environ.get("REALWORLD_TAG", "")
    for label in labels:
        p = parsers[label]
        types = FILE_TYPES.get(label)
        if not types:
            print(f"skip {label}: no file-type map", file=sys.stderr)
            continue
        files = sorted(f for f in all_files if matches_path(label, f, types))
        total_matching = len(files)
        if len(files) > args.max_files:
            step = len(files) / args.max_files
            files = [files[int(i * step)] for i in range(args.max_files)]
        if not files:
            summary[label] = {"files": 0}
            print(f"{label}: no corpus files", file=sys.stderr)
            continue
        abs_files = [str(root / f) for f in files]
        t0 = time.monotonic()
        bins = bc.build_parser(p, rt, rt_objs)
        if "error" in bins:
            summary[label] = {"build_error": bins["error"]}
            continue

        rel = parse_all(bins["rel"]["exe"], abs_files, DEADLINE_MS["rel"], args.jobs)
        entry = {"matching_files": total_matching, "sampled": len(files), "fork": summarize(rel)}
        if args.dump_errors:
            cats = dump_errors(label, bins["rel"]["exe"], files, abs_files, rel,
                               OUT / f"{label.replace('/', '__')}{out_suffix}.errors.tsv", args.jobs)
            outside = sum(n for c, n in cats.items() if c != "grammar?")
            valid = entry["fork"]["files"] - outside
            entry["error_categories"] = dict(cats)
            entry["clean_pct_all"] = round(100 * entry["fork"]["clean"] / max(1, entry["fork"]["files"]), 2)
            entry["clean_pct_valid"] = round(100 * entry["fork"]["clean"] / max(1, valid), 2)
        if label in AMBIGUOUS:
            entry["ambiguous_extension"] = AMBIGUOUS[label]

        if not args.no_asan:
            asan = parse_all(bins["asan"]["exe"], abs_files, DEADLINE_MS["asan"], args.jobs)
            mism = [files[i] for i, (a, b) in enumerate(zip(rel, asan))
                    if a.get("status") == b.get("status") == "ok" and a["hash"] != b["hash"]]
            entry["asan"] = summarize(asan)
            entry["asan_vs_release_tree_mismatch"] = len(mism)
            entry["asan_vs_release_examples"] = mism[:10]
            entry["asan_findings"] = [{"file": files[i], "status": r["status"], "detail": r.get("detail")}
                                      for i, r in enumerate(asan) if r.get("status") in ("crash", "sanitizer")][:50]
        worst = sorted(((r.get("errors", 0) + r.get("missing", 0), i) for i, r in enumerate(rel)
                        if r.get("status") == "ok" and r["has_error"]), reverse=True)[:30]
        entry["error_examples"] = [{"file": files[i], "error_nodes": n,
                                    "first_error": first_error(bins["rel"]["exe"], abs_files[i])} for n, i in worst]
        entry["failures"] = [{"file": files[i], "status": r["status"], "detail": r.get("detail"),
                              "bytes": r.get("bytes")}
                             for i, r in enumerate(rel) if r.get("status") not in ("ok",)][:50]

        if label in baselines:
            bbins = build_other(label, Path(baselines[label]), rt, rt_objs)
            base = parse_all(bbins["rel"]["exe"], abs_files, DEADLINE_MS["rel"], args.jobs)
            entry["baseline"] = summarize(base)
            entry["baseline_src"] = baselines[label]
            regress, fixed, changed, more, err_fewer = [], [], [], [], 0
            for i, (a, b) in enumerate(zip(rel, base)):
                if a.get("status") != "ok" or b.get("status") != "ok":
                    if a.get("status") != "ok" and b.get("status") == "ok":
                        regress.append(i)
                    continue
                if a["has_error"] and not b["has_error"]:
                    regress.append(i)
                elif b["has_error"] and not a["has_error"]:
                    fixed.append(i)
                elif not a["has_error"] and a["khash"] != b["khash"]:
                    changed.append(i)
                elif a["has_error"] and b["has_error"]:
                    ea, eb = a["errors"] + a["missing"], b["errors"] + b["missing"]
                    if ea > eb:
                        more.append((ea - eb, i))
                    err_fewer += ea < eb
            entry["diff"] = {"regressions": len(regress), "fixed": len(fixed), "trees_changed": len(changed),
                             "both_error_more_errors": len(more), "both_error_fewer_errors": err_fewer}
            more.sort(reverse=True)
            entry["more_errors_examples"] = [
                {"file": files[i], "extra_error_nodes": d, "fork_first_error": first_error(bins["rel"]["exe"], abs_files[i]),
                 "baseline_first_error": first_error(bbins["rel"]["exe"], abs_files[i])} for d, i in more[:25]]
            entry["regression_examples"] = [
                {"file": files[i], "fork": rel[i].get("status") if rel[i].get("status") != "ok" else
                 first_error(bins["rel"]["exe"], abs_files[i])} for i in regress[:40]]
            entry["fixed_examples"] = [files[i] for i in fixed[:10]]
            # What changed in trees that are clean under both: named-kind counts.
            gained, lost = collections.Counter(), collections.Counter()
            for i in changed[:300]:
                ka, kb = kinds(bins["rel"]["exe"], abs_files[i]), kinds(bbins["rel"]["exe"], abs_files[i])
                for k in set(ka) | set(kb):
                    d = ka[k] - kb[k]
                    if d > 0:
                        gained[k] += d
                    elif d < 0:
                        lost[k] += -d
            entry["changed_trees_kinds"] = {"sampled_files": min(300, len(changed)),
                                            "more_of": gained.most_common(15), "fewer_of": lost.most_common(15)}
            entry["changed_examples"] = [files[i] for i in changed[:10]]
        entry["secs"] = round(time.monotonic() - t0, 1)
        summary[label] = entry
        (OUT / f"{label.replace('/', '__')}{out_suffix}.json").write_text(json.dumps(entry, indent=2))
        f = entry["fork"]
        line = (f"{label}: {f['files']} files, {f['clean']} clean, {f['with_errors']} with errors "
                + (f"[clean {entry['clean_pct_all']}% of all, {entry['clean_pct_valid']}% of valid; "
                   f"causes {entry['error_categories']}] " if "error_categories" in entry else "")
                + f"({f['error_node_pct']}% error nodes), {f['timeouts']} timeouts, {f['crashes']} crashes")
        if "asan" in entry:
            line += f"; asan {entry['asan']['crashes']} crashes {entry['asan']['sanitizer']} findings, " \
                    f"{entry['asan_vs_release_tree_mismatch']} tree mismatches"
        if "diff" in entry:
            d = entry["diff"]
            line += f"; vs baseline: {d['regressions']} regressions, {d['fixed']} fixed, {d['trees_changed']} changed"
        print(line, flush=True)

    (OUT / "summary.json").write_text(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
