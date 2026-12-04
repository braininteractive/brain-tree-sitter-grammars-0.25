; Language injections for Vue single-file components.
;
; Self-contained and portable: only standard predicates (#eq?, #any-of?,
; #not-match?, #set!), no editor-specific ones and no `; inherits:`, so the
; query runs unchanged in the tree-sitter runtime (Rust, C, CLI) as well as in
; editors. Every injection names its language with `#set! injection.language`.
; (Editor-flavoured queries remain in queries/vue/ and queries/html_tags/.)

; ---------------------------------------------------------------- <script>

; <script> / <script setup> with no lang attribute -> JavaScript
((script_element
  (start_tag) @_tag
  (raw_text) @injection.content)
  (#not-match? @_tag "\\slang\\s*=")
  (#set! injection.language "javascript"))

; <script lang="ts"> -> TypeScript
((script_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#any-of? @_lang "ts" "typescript")
  (#set! injection.language "typescript"))

; <script lang="tsx"> -> TSX
((script_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#eq? @_lang "tsx")
  (#set! injection.language "tsx"))

; <script lang="js"> / <script lang="jsx"> -> JavaScript (the grammar covers JSX)
((script_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#any-of? @_lang "js" "jsx" "javascript")
  (#set! injection.language "javascript"))

; ---------------------------------------------------------------- <style>

; <style> / <style scoped> / <style module> with no lang attribute -> CSS
((style_element
  (start_tag) @_tag
  (raw_text) @injection.content)
  (#not-match? @_tag "\\slang\\s*=")
  (#set! injection.language "css"))

((style_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#any-of? @_lang "css" "postcss")
  (#set! injection.language "css"))

((style_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#eq? @_lang "scss")
  (#set! injection.language "scss"))

((style_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#eq? @_lang "sass")
  (#set! injection.language "sass"))

((style_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#eq? @_lang "less")
  (#set! injection.language "less"))

((style_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (raw_text) @injection.content)
  (#eq? @_attr "lang")
  (#any-of? @_lang "styl" "stylus")
  (#set! injection.language "stylus"))

; ---------------------------------------------------------------- <template>

; <template lang="pug"> -> Pug (the template body is then plain text)
((template_element
  (start_tag
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (text) @injection.content)
  (#eq? @_attr "lang")
  (#eq? @_lang "pug")
  (#set! injection.language "pug"))

; {{ expression }} -> a TypeScript expression (TypeScript also accepts plain JavaScript)
((interpolation
  (raw_text) @injection.content)
  (#set! injection.language "typescript"))

; v-if="..."  :prop="..."  @event="..."  v-bind / v-on / v-model / v-slot values.
; v-for ("item in items") and v-slot destructuring use Vue's own micro-syntax
; around a TypeScript expression.
((directive_attribute
  (quoted_attribute_value
    (attribute_value) @injection.content))
  (#set! injection.language "typescript"))

; Plain HTML attributes that hold code: style="..." -> CSS, on*="..." -> JavaScript
((attribute
  (attribute_name) @_attr
  (quoted_attribute_value
    (attribute_value) @injection.content))
  (#eq? @_attr "style")
  (#set! injection.language "css"))

((attribute
  (attribute_name) @_attr
  (quoted_attribute_value
    (attribute_value) @injection.content))
  (#match? @_attr "^on[a-z]+$")
  (#set! injection.language "javascript"))

; ---------------------------------------------------------------- custom blocks

; <i18n> -> JSON by default; lang="yaml" / "yml" / "json5" override it
((element
  (start_tag
    (tag_name) @_name) @_tag
  (text) @injection.content)
  (#eq? @_name "i18n")
  (#not-match? @_tag "\\slang\\s*=")
  (#set! injection.language "json"))

((element
  (start_tag
    (tag_name) @_name
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (text) @injection.content)
  (#eq? @_name "i18n")
  (#eq? @_attr "lang")
  (#any-of? @_lang "yaml" "yml")
  (#set! injection.language "yaml"))

((element
  (start_tag
    (tag_name) @_name
    (attribute
      (attribute_name) @_attr
      [(quoted_attribute_value (attribute_value) @_lang) (attribute_value) @_lang]))
  (text) @injection.content)
  (#eq? @_name "i18n")
  (#eq? @_attr "lang")
  (#eq? @_lang "json5")
  (#set! injection.language "json5"))

; <docs> -> Markdown
((element
  (start_tag
    (tag_name) @_name)
  (text) @injection.content)
  (#eq? @_name "docs")
  (#set! injection.language "markdown"))
