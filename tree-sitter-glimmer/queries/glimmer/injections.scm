; comments
((comment_statement) @injection.content
  (#set! injection.language "comment"))

; <style> tags: mustaches split the text (`width: {{w}}px`), read as one
((style_element
  (raw_text) @injection.content)
 (#set! injection.language "css")
 (#set! injection.include-children)
 (#set! injection.combined)
 )

; <script> tags
((script_element
  (raw_text) @injection.content)
 (#set! injection.language "javascript")
 (#set! injection.include-children)
 (#set! injection.combined)
)
