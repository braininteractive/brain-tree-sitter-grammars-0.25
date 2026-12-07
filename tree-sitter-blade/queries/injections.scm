; The script and style rules of tree-sitter-html, with `injection.combined`: Blade echoes,
; comments and directives split a script or a style into several raw_text nodes, and the
; pieces are parsed as one document.

; <script> without a (non-empty) type attribute: classic JavaScript.
((script_element
  (start_tag) @_start
  (raw_text) @injection.content)
 (#not-match? @_start "(?i)\\stype\\s*=\\s*(\"[^\"]|'[^']|[^\"'\\s>])")
 (#set! injection.language "javascript")
 (#set! injection.combined))

; <script type="module">, <script type="text/javascript"> and the other
; JavaScript MIME types.
((script_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [
        (attribute_value) @_type
        (quoted_attribute_value (attribute_value) @_type)
      ]))
  (raw_text) @injection.content)
 (#match? @_attr "^(?i)type$")
 (#match? @_type "^(?i)(module|(text|application)/(x-)?(java|ecma)script|text/(jscript|livescript)|text/javascript1\\.[0-5])$")
 (#set! injection.language "javascript")
 (#set! injection.combined))

; <script type="importmap">, <script type="speculationrules">,
; <script type="application/json">, <script type="application/ld+json"> and
; other JSON payloads.
((script_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [
        (attribute_value) @_type
        (quoted_attribute_value (attribute_value) @_type)
      ]))
  (raw_text) @injection.content)
 (#match? @_attr "^(?i)type$")
 (#match? @_type "^(?i)(importmap|speculationrules|application/json|text/json|application/[-.a-z0-9]+\\+json)$")
 (#set! injection.language "json")
 (#set! injection.combined))

((style_element
  (raw_text) @injection.content)
 (#set! injection.language "css")
 (#set! injection.combined))

((php_only) @injection.content
  (#set! injection.language "php_only"))

((parameter) @injection.content
    (#set! injection.include-children)
    (#set! injection.language "php_only"))

((text) @injection.content
    (#has-ancestor? @injection.content "envoy")
    (#set! injection.combined)
    (#set! injection.language bash))

; Livewire attributes
; <div wire:click="baz++">
(attribute
  (attribute_name) @_attr
    (#any-of? @_attr "wire:model"
      "wire:click"
      "wire:stream"
      "wire:text"
      "wire:show")
  (quoted_attribute_value
    (attribute_value) @injection.content)
  (#set! injection.language "javascript"))


; AlpineJS attributes
; <div x-data="{ foo: 'bar' }" x-init="baz()">
(attribute
  (attribute_name) @_attr
    (#match? @_attr "^x-[a-z]+")
    (#not-any-of? @_attr "x-teleport" "x-ref" "x-transition")
  (quoted_attribute_value
    (attribute_value) @injection.content)
  (#set! injection.language "javascript"))
; <div :foo="bar" @click="baz()">
(attribute
  (attribute_name) @_attr
    (#match? @_attr "^[:@][a-z]+")
  (quoted_attribute_value
    (attribute_value) @injection.content)
  (#set! injection.language "javascript"))

; Blade escaped JS attributes
; <x-foo ::bar="baz" />
(element
  (_
    (tag_name) @_tag
      (#match? @_tag "^x-[a-z]+")
  (attribute
    (attribute_name) @_attr
      (#match? @_attr "^::[a-z]+")
    (quoted_attribute_value
      (attribute_value) @injection.content)
    (#set! injection.language "javascript"))))

; Blade PHP attributes
; <x-foo :bar="$baz" />
(element
  (_
    (tag_name) @_tag
      (#match? @_tag "^x-[a-z]+")
    (attribute
      (attribute_name) @_attr
        (#match? @_attr "^:[a-z]+")
      (quoted_attribute_value
        (attribute_value) @injection.content)
      (#set! injection.language "php_only"))))
