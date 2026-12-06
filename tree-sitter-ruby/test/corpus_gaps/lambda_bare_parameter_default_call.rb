# Known gap: in a lambda without parentheses around its parameters, the first `{` at the lambda's
# own nesting level is its body (Ruby's lexer, `tLAMBEG`); the grammar attaches it as a block to
# a default value that ends with a call (`b()`).
f = -> a = b() { a }
