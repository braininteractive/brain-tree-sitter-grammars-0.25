> **C-symbol rename (2026-07-17, fork.6):** grammar name changed `hcl` -> `hcl_ng`, so the
> exported C symbols are now `tree_sitter_hcl_ng` / `tree_sitter_hcl_ng_external_scanner_*`,
> and the crate declares `links = "tree_sitter_hcl_ng"`. Reason: crates.io `tree-sitter-hcl`
> (pulled transitively by ast-grep-language) exports the same `tree_sitter_hcl` symbol — the
> identical latent link-time collision that silently broke kotlin. Rust consumers are
> unaffected (`tree_sitter_hcl::LANGUAGE` as before); C/FFI consumers must use the new
> symbol. Node kinds unchanged; corpus 102/102.

# tree-sitter-hcl

> **Provenance (fork):** forked from <https://github.com/MichaHoffmann/tree-sitter-hcl>
> (commit `64ad627`, 2026-01-17), pinned for reproducible builds.
> **Upstream status:** already 0.25-clean — modern `tree-sitter-language` `LanguageFn`
> Rust binding and `parser.c` at ABI 15; verified against tree-sitter 0.25 with
> tree-sitter-cli 0.25.10. No binding or grammar changes were needed.
> **Changes vs upstream:** added a synthetic smoke-test corpus
> (`test/corpus_smoke/`, 12 Terraform/HCL files) and `tests/smoke.rs`. Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13:** real-world fixes in `make_grammar.js`, shared by `hcl_ng` and the
> `dialects/terraform` grammar (both regenerated; node-types additive only: `attribute` may hold
> `string_lit`). Now parsed: numbers with an exponent and no fraction (`1e10`); and the older HCL
> syntax still read by Consul, Nomad and Vault agent configuration: nested objects without `=`
> inside objects (`config { ... }` in a list of objects), commas between attributes, quoted
> attribute names and block types (`"driver.raw_exec.enable" = "1"`, `"meta" { }`), dotted
> attribute names (`driver.allowlist = "x"`, `disable_compat_1.9 = true`). Clean files: local
> corpus 95.4% (3653/3830) → 98.98% (3791/3830) of all files, 100% of valid ones (the 33 left
> are hashicorp/hcl v1 parser test fixtures and Terraform <= 0.11 test inputs; 6 more are
> encrypted files or invalid fixtures); terraform-aws-vpc + terraform-aws-eks +
> terraform-provider-aws (`*.tf`) + nomad 5931/5948 → 5947/5948 (the one left is an Upstart job
> named `.nomad`); terragrunt + terraform-google-kubernetes-engine + consul +
> packer-plugin-amazon + vault 4696/4728 → 4716/4728 (the 12 left are terragrunt's invalid test
> fixtures).
> **Licence:** Apache-2.0, unchanged (upstream licence is not MIT/BSD/ISC).
> **fork.19 — checked against hclsyntax** (hashicorp/hcl v2.25.0 `ParseConfig`; one fact per attribute
> and block: name, label count, value shape two levels deep: operators, conditionals, calls, collections,
> templates, traversal steps). Local corpus: 3,791 of 3,830 clean before and after, 0 regressions, 2
> changed trees (the fix below); of the 3,605 files hclsyntax accepts, 3,603 → 3,605 agree and none fail
> here (the 225 it rejects are HCL 1 configurations and fixtures, Terraform ≤ 0.11 inputs and invalid
> fixtures; 186 of them parse here, HCL 1 forms being accepted since fork.13). Two rounds of fresh repos (9
> projects, 6,797 files) found nothing new. Parse table 691 states, unchanged; node-types unchanged;
> speed unchanged (paired CPU time). Fix, in `make_grammar.js` (both `hcl_ng` and `dialects/terraform`
> regenerated): `a ? b : c ? d : e` is `a ? b : (c ? d : e)`, as hclsyntax reads it
> (`parseTernaryConditional`: the predicate holds operations only, each result is a whole expression; the
> spec's `Conditional = Expression "?" Expression ":" Expression` leaves the grouping open). It was
> `(a ? b : c) ? d : e`. Corrected expectation: upstream test "nested conditional expression expression
> without parentheses" (`conditionals.txt`). Case: `test/corpus/fork15_xcheck.txt` (1). Known
> differences: HCL 1 interpolation inside strings (`"${element(split(\",\", x))}"`); attributes need no
> line break between them (`a = 1 b = 2` parses); nested splats (`x.*.*`) parse.

tree-sitter grammar for the [HCL](https://github.com/hashicorp/hcl/blob/main/hclsyntax/spec.md) language

## Try It Out

Try the parser in the [playground](https://tree-sitter-grammars.github.io/tree-sitter-hcl/)

## Example

Highlighting `example/example.hcl`:

![Highlighting Example](https://i.imgur.com/yUJ0ybK.png)

## Developing

It is recommended to use `nix` to fulfill all development dependencies. To activate the development environment simply run `nix-shell` in the project root.

## Running Tests

To run tests simply run `nix-shell --run 'tree-sitter test'`.

## Compliance

The directory `example/real_world_stuff` contains a corpus of hcl files that I found with the github query `language:HCL` for users `coreos`, `hashicorp`, `oracle` and `terraform-community-modules`.

```bash
tree-sitter parse --quiet --stat example/real_world_stuff/*/*

Total parses: 1892; successful parses: 1892; failed parses: 0; success percentage: 100.00%
```

## Fuzzing

See the [fuzzing repo for this parser](https://github.com/MichaHoffmann/tree-sitter-hcl-fuzz)

## Attributions

Pages were copied from https://github.com/m-novikov/tree-sitter-sql

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
