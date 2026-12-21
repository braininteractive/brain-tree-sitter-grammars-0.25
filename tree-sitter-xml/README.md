# tree-sitter-xml (fork)

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-xml/actions)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![npm][npm]](https://www.npmjs.com/package/@tree-sitter-grammars/tree-sitter-xml)
[![crates][crates]](https://crates.io/crates/tree-sitter-xml)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-xml/)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-xml>
> (commit `5000ae8f22d11fbe93939b05c1e37cf21117162d`, 2026-01-21, version 0.7.0).
> **Generator:** both parsers (`xml/`, `dtd/`, sharing `common/`) regenerated with tree-sitter CLI 0.25.10
> -> ABI 15 (`LANGUAGE_VERSION 15`). C symbols `tree_sitter_xml` and `tree_sitter_dtd`.
> **Reference parsers used to check the fixes:** `xmllint --noout` (libxml2) decides whether a file is
> well-formed; Python's `xml.parsers.expat` provides the reference projection (elements, attributes, text,
> references, comments, PIs, declarations) that the tree must reproduce.
> **Changes vs upstream (fork.24):**
> - Names. Upstream `Name`/`Nmtoken` were ASCII-only and the scanner cut tag names to `char` and used
>   the locale-dependent `iswalnum`: `<données>`, `<日本語>` and astral-plane names were errors. Names
>   now follow the XML 1.0 fifth-edition `NameStartChar` / `NameChar` ranges in both the grammar (Unicode
>   regexes) and the scanner.
> - Processing instructions. The scanner required a newline after `?>` and stopped at newlines, so
>   multi-line PIs and `<?pi x?>text` failed. A PI now ends at `?>` wherever that is. `xml-model` /
>   `xml-stylesheet` become `XmlModelPI` / `StyleSheetPI` only when the rest is pseudo-attributes
>   (checked by lookahead); otherwise they are plain PIs. A PI named `xml` (any case) is never a plain PI.
> - CDATA. `]]]>` and an empty or bracket-only section were mishandled. `CData` is now a node over
>   hidden text and bracket tokens: the scanner returns text up to a run of two or more `]` before `>`, and
>   a run of three or more as one bracket token, in linear time (a 4 MB run of brackets parses in 0.03 s;
>   state: remaining bracket count). An unterminated section returns what was read.
> - Characters. Raw control characters (outside the XML `Char` production) in text, comments, PIs,
>   attribute and entity values are errors; character references to NUL, surrogates, U+FFFE, U+FFFF and
>   above U+10FFFF are errors (`CharRef` regexes verified against Python for all code points, with leading
>   zeros and both hex cases). `&#1;` and similar C0 references stay accepted (legal in XML 1.1).
> - Prolog. Whitespace before the XML declaration is an error (as in every version of the language).
>   A UTF-8 byte-order mark or a UTF-16 BOM character at the start is accepted (hidden `_bom`).
>   The scanner no longer returns a `<!--` comment when COMMENT is not a valid symbol.
> - Internal subset. `EntityValue` may contain `<`; the subset no longer needs a separator after every
>   declaration, so parameter-entity references between declarations (`%a;<!ELEMENT ...>%b;`) parse.
> - DTD declarations. `NotationType` is `Name (S? '|' S? Name)*` (it needed two or more names, in the
>   wrong order); `<!NOTATION n PUBLIC "x">` parses (a real LR(1) conflict, declared); content models
>   with mixed `,` and `|` at one level are errors (separate choice and sequence groups); a parameter-entity
>   reference may touch neighbouring tokens, appear in enumerations, in attribute lists, and stand for a
>   type, a default or both. The default declaration of an attribute definition is required (upstream
>   accepted `<!ATTLIST e x CDATA>`) and needs white space before it, except when a parameter-entity
>   reference supplies the type or the default; two parameter-entity references in a row are list items.
> - External subset (`dtd`). IGNORE sections are no longer parsed as declarations: the new external token
>   `ignoreSectContents` spans the content up to the matching `]]>` (nested `<![` counted). A conditional
>   section keyword that is a parameter-entity reference is parsed as declarations. A text declaration
>   needs the encoding and the version is optional. An empty external subset is a valid `extSubset`.
> - Scanner state (`xml`). The serialized state kept the outermost open tags, dropped the innermost and
>   filled the rest with empty strings, so deep documents lost end-tag checking exactly where it matters.
>   Names now live in one arena; the state holds the innermost tags that fit in 1024 bytes and a counter of
>   outer "wildcard" tags (any end tag may close them), so handling stays O(1) per token: 100,000 nested
>   elements parse in 0.75 s. Names above 255 bytes are saved as a 251-byte prefix plus a 4-byte hash of the
>   whole name. A mismatched end tag is still an ERROR. `/>` always sets its result symbol.
> - Tests: five upstream corpus tests lost the blank line before `<?xml` (it made the declaration
>   illegal under the new rule); the upstream `BookStore.dtd` example had two attribute definitions
>   without a default declaration (`CDATA>`), now `CDATA #IMPLIED`; the upstream test "Invalid processing instruction" no longer expects an
>   error (text after `?>` is character data, xmllint accepts it; the test name is kept). New cases are in
>   `test/corpus/fork24.txt`; `test/corpus_smoke/` holds synthetic files for both parsers;
>   `tests/smoke.rs` pins control characters, byte-order marks, UTF-16, long names, deep nesting and long
>   bracket runs; `tests/node_types.rs` checks every visible named kind has a node-types entry.
>
> **Performance.** Linear on well-formed input: 9 MB/s on element-heavy text, 12 MB single text, attribute,
> comment, CDATA or PI tokens in 0.06 s, 100,000 nested elements in 0.75 s, 1,000,000 siblings in 1 s. On
> input that is not well-formed, tree-sitter's own error recovery (`ts_parser__recover`) is quadratic in the
> length of one run of skipped tokens: a 4 MB file of concatenated documents (several roots) takes about
> 7 s (upstream grammar: 62 s). This is a runtime property; the grammar cannot avoid it without accepting
> multiple roots.
>
> **Encodings.** tree-sitter reads UTF-8 or UTF-16. A UTF-8 BOM or a UTF-16 BOM character is accepted at
> the document start. Latin-1 and other encodings must be transcoded to UTF-8 by the caller (the
> `encoding=` text stays in the tree); UTF-32 and EBCDIC are not supported; gzip data is not XML.
>
> **Well-formedness policy.** A file xmllint accepts parses with no ERROR or MISSING node and projects like
> expat. For files that are not well-formed the parser gives an ERROR only where the text is invalid in
> every version of the language and never at the cost of a valid file. Known classes that are not
> detected because they are not context-free or depend on other files: duplicate attribute names,
> undefined or recursive entities, namespace errors, validity errors, parameter entities inside the
> internal subset, names allowed only by the fourth edition's tables, XML 1.1 constructs, errors
> inside external files, and an IGNORE-valued parameter-entity keyword section that holds
> non-declarations.
>
> **fork.28: a parameter-entity reference as the definition of an entity** (`<!ENTITY % m.mod %m.decl;>`
> in the driver files of the XHTML, SVG and MathML modularization; `<!ENTITY g %g.decl;>`, optionally
> followed by `NDATA`). In the external subset a reference may stand for tokens of a declaration;
> `PEDecl` and `GEDecl` now take it where `EntityValue` or `ExternalID` stands (common code, both
> parsers). node-types additive: `PEDecl` gains a `PEReference` child. Parse states unchanged (dtd 361,
> xml 506). Case `test/corpus/fork28.txt`. Real code against fork.27: `.dtd`/`.mod`/`.ent` files 650 →
> 656 of 676 clean, the 5,000-file XML sample unchanged; 0 regressions, 0 changed trees. Of the 20 DTD
> files left, 16 are not XML DTDs (xmllint rejects them: HTML 4.01 SGML DTDs and entity sets, an SGML
> content model, a `<!DOCTYPE` fragment, text stubs) and 4 are Shift_JIS, EUC-JP, ISO-2022-JP or UTF-16
> text (see Encodings). `tree-sitter fuzz` with seeds 1, 2 and 3: 0 failures.

A tree-sitter parser for XML & DTD files.

## References

- [Extensible Markup Language (XML) 1.0](https://www.w3.org/TR/xml/)
- [Associating Schemas with XML documents 1.0](https://www.w3.org/TR/xml-model/)
- [Associating Style Sheets with XML documents 1.0](https://www.w3.org/TR/xml-stylesheet/)

## Editors

- [x] Neovim
- [ ] Helix _(has alternatives)_
- [x] Emacs
- [ ] Zed

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-xml/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/%40tree-sitter-grammars%2Ftree-sitter-xml?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-xml?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-xml?logo=pypi&logoColor=ffd242
