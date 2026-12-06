# tree-sitter-protobuf (fork)

> **Provenance (fork):** forked from <https://github.com/Clement-Jean/tree-sitter-proto>
> (commit `5c09ab434ea6a1dd03635ce58844b69a8d6bd90f`, 2024-03-27).
> **Changes vs upstream:** chosen over three rival grammars for the largest corpus (144
> cases vs 54); protobuf is a frozen spec so upstream dormancy is acceptable. Full
> modernization: ABI 14 -> 15 regen, tree-sitter.json added, legacy binding rewritten to
> LanguageFn. Covers proto2 and proto3. NOTE: crate name is `tree-sitter-protobuf`, C
> symbol tree_sitter_proto; added a synthetic smoke-test corpus (test/corpus_smoke/, 10
> files) and tests/smoke.rs. Upstream corpus: 72/72; smoke corpus: 0.00% error nodes
> under the cargo <5% gate. Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **fork.13:** real-world fixes in `grammar.js` (node-types additive only: new fields
> `message.visibility`, `enum.visibility`, `group_field.options`; `import.modifier` also takes
> `option`; `message_value.name` also takes `full_ident`; `option_name.part` also takes `.`;
> `enum_body` may hold `reserved`, `extensions` may hold `field_options`, `field_names` may hold
> `identifier`). The proto2 / proto3 / editions message rules are merged: their differences are
> protoc's semantic checks, not syntax. Now parsed: files without a `syntax` statement; proto2
> map fields and oneof fields without a label; editions files with `extend` / `extensions`,
> extension-range options (`[declaration = {...}]`) and bare reserved names; enum `reserved` with
> negative ranges; text-format option values with `[ext.name]` / `[type.url/Msg]` keys and empty
> or nested lists; adjacent string literals; `(.pkg.opt)` option names; identifiers starting
> with `_`; `\x` with one hex digit; group options; edition 2024 `import option`, `export` /
> `local` visibility (still usable as package and type names) and test editions (`"UNSTABLE"`).
> A label-less `group` inside a proto2 `oneof` is the new kind `oneof_group` (the fields of
> `group_field` minus `label`, which stays required there).
> Clean files: local corpus 77.7% (7245/9325) → 99.56% (9284/9325) of all files, 100% of valid
> ones; googleapis (subset) + envoy api + grpc 996/1035 → 1034/1035 (the one left is invalid on
> purpose); protobuf + istio/api + bazel + tensorflow 673/807 → 807/807.
> **fork.15 (cross-check against protoc 36.2):** node-types additive except one relaxation:
> `source_file` children `required` true → false, so empty and comment-only files parse (protoc
> accepts them); new kind `syntax` (`version: string`) for a version written as any other string
> literal (`syntax = "proto" "2";`, `"proto\x32"`: protoc evaluates the literal and then checks the
> value), the canonical literals keep `syntax2` / `syntax3` / `syntaxEditions`; `message_value` may
> hold `comment` (text-format `# ...` comments between the fields of an aggregate option value).
> Now parsed: `map` as a type name when no `<` follows (`map m = 1;`, as protoc reads it) and Any type
> URLs with several `/` segments (`[buf.build/types/pkg.Msg]`). Parse states 470 → 460, speed
> unchanged. Structure (definitions, fields with numbers/labels/types, oneofs, enum values, rpcs,
> extensions, reserved ranges, option lines) agrees with protoc's descriptors on the files both
> accept: local corpus 9193/9193, twelve fresh projects 1428/1431 (in the 3 others, test edition
> `UNSTABLE` files, protoc records `int32` fields as `sfixed32`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-proto

tree-sitter grammar for Protobuf


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
