# Ruby 4.0: a line starting with ||, &&, `and` or `or` continues the previous
# line -- beyond this fork's Ruby 3.4 target. Parses with a MISSING node.
ready = true
cached = false
result = ready
  || cached
  && ready
other = ready
  and cached
