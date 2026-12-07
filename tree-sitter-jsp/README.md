# tree-sitter-jsp

> **Provenance (fork):** forked from <https://github.com/karlvr/tree-sitter-jsp>
> (commit `5cec1a3`, 2026-04-01).
> **Changes vs upstream:** added a Rust crate (`Cargo.toml`,
> `bindings/rust/lib.rs` with the `tree-sitter-language` `LanguageFn` API,
> `bindings/rust/build.rs` compiling `src/parser.c` and the external
> `src/scanner.c`) — upstream ships Swift/C bindings only; enabled
> `bindings.rust` in `tree-sitter.json`; `parser.c` regenerated with
> tree-sitter-cli 0.25.10 (ABI 15, unchanged output); added a synthetic
> smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`; added
> `/target` to `.gitignore`. No grammar-rule changes.
> **Rebase policy:** binding-only diff, rebased onto upstream when it moves;
> retired if upstream ships an equivalent 0.25 Rust binding.
> **Licence:** MIT, © 2026 braininteractive. Upstream declares MIT (package.json/tree-sitter.json) but ships no
> LICENSE file; its MIT notice, with the upstream attribution, is kept in LICENSE.
> **Upstream PR:** pending (link will be added here once opened).
> - **fork.19 — trees checked against Apache Jasper** (the JSP parser of Tomcat 9.0.124, with tag
>   library and include resolution stubbed so that each page is read on its own): every comment,
>   directive (name, attribute names and values), declaration, expression, scriptlet and EL
>   expression, with positions, and the template text around them. Local corpus (4,711 `.jsp` files):
>   4,656 → 4,690 identical (with the directive structure in the comparison: 762 → 4,690); three
>   rounds of fresh projects (OpenMRS legacy UI, Roller, Spring petclinic, displaytag; JPetStore,
>   WebGoat-Legacy, struts-examples, JEECG, OpenCms; Pluto, Jakarta EE examples, TomEE: 1,376 files):
>   every disagreement fixed or explained. Parse table 43 → 55 states, about 5% slower (paired CPU
>   time): the cost of the directive structure. Corpus: `test/corpus/fork15-xcheck.txt` (8 cases).
>   1. Directives have structure (node-types additive): `directive_attribute` keeps its kind and range
>      and gains `name: (directive_name)` and `(attribute name: (attribute_name) value: (attribute_value))`
>      children; a quoted value may hold `%>`. The upstream tests `Directive` and `Mixed JSP page`
>      (`basic.txt`) are updated: their expected trees only gain these children.
>   2. EL expressions end where Jasper ends them: strings in either quote with any number of backslash
>      escapes (`${'\'\''}`, `${"}"}`), nested braces (EL 3.0: `${{1, 2}.stream().count()}`), and a
>      backslash pair outside strings (a quote escaped for a custom action's attribute: `${m[\"k\"]}`).
>   3. `\${` and `\#{` are template text (JSP.1.6); an element right after `$` or `#` (`$<%= x %>`) was
>      swallowed by the text.
>   4. Code and directives end at the first `%>` (`<% // 100%%>`); a comment closed by a run of dashes
>      (`<%-- x ---%>`) no longer runs on to a later `--%>`.
>   Known limits: a page that sets `isELIgnored` or `deferredSyntaxAllowedAsLiteral` still reads `${`
>   and `#{` as EL (page configuration); custom and standard actions (`<c:if>`, `<jsp:include>`) are
>   host markup, so quotes escaped at the attribute level (`echo="${'a \\'b'}"`) are not undone, and
>   XML-syntax scripting elements (`<jsp:scriptlet>`, JSP documents) stay host text; UTF-16 pages are
>   not read.

JSP (JavaServer Pages) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

## Features

- JSP directives (`<%@ ... %>`)
- Declarations (`<%! ... %>`)
- Scriptlets (`<% ... %>`)
- Expressions (`<%= ... %>`)
- Comments (`<%-- ... --%>`)
- Expression Language (`${...}` and `#{...}`)
- Language injection queries for Java code blocks and HTML content

## Usage

### Swift (SPM)

Add the package as a dependency in your `Package.swift`:

```swift
dependencies: [
    .package(url: "https://github.com/karlvr/tree-sitter-jsp", from: "0.1.0"),
]
```

Then add it to your target's dependencies:

```swift
.product(name: "TreeSitterJSP", package: "tree-sitter-jsp"),
```

Use the parser:

```swift
import TreeSitterJSP
import SwiftTreeSitter

let language = Language(tree_sitter_jsp())
```

### Node.js

```sh
npm install tree-sitter tree-sitter-jsp
```

```javascript
const Parser = require("tree-sitter");
const JSP = require("tree-sitter-jsp");

const parser = new Parser();
parser.setLanguage(JSP);

const tree = parser.parse("<%= request.getParameter(\"name\") %>");
console.log(tree.rootNode.toString());
```

## Developing

### Building

```sh
npm install
npm run build
```

### Testing

```sh
npm test
```

## References

- [JSP Specification](https://jakarta.ee/specifications/pages/)
- [Expression Language Specification](https://jakarta.ee/specifications/expression-language/)

## License

MIT

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
