[
  "require"
  "replace"
  "go"
  "toolchain"
  "exclude"
  "retract"
  "module"
  "godebug"
] @keyword

"=>" @operator

(comment) @comment

[
(version)
(go_version)
] @string

(godebug_spec
  key: (godebug_key) @property
  value: (godebug_value) @string)
