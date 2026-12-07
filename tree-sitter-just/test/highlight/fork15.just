mod docs

alias serve := docs::serve
#              ^^^^ namespace
#                  ^^ punctuation.delimiter
#                    ^^^^^ function.call

all: docs::build (docs::lint "strict")
#    ^^^^ namespace
#          ^^^^^ function.call
#                       ^^^^ function.call

[linux]
#^^^^^ attribute
unexport TMPDIR
# <- keyword.control.import
#        ^^^^^^ variable

home := x'~/bin' + f"{{name}}"
#       ^^^^^^^^ string
#                  ^^^^^^^^^^^ string
