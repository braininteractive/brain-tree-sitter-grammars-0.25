; <script> without a (non-empty) type attribute: classic JavaScript.
((script_element
  (start_tag) @_start
  (raw_text) @injection.content)
 (#not-match? @_start "(?i)\\stype\\s*=\\s*(\"[^\"]|'[^']|[^\"'\\s>])")
 (#set! injection.language "javascript"))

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
 (#set! injection.language "javascript"))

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
 (#set! injection.language "json"))

((style_element
  (raw_text) @injection.content)
 (#set! injection.language "css"))
