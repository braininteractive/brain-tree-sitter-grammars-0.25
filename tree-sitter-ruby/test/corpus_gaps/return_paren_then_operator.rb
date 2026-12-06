# Known gap: after `return`, `break` and `next`, Ruby reads `(` as a grouping parenthesis, so an
# operator after the group belongs to the returned value. The grammar reads `return(...)` as an
# argument list (one node for the common `return(x)`), and the operator then applies to `return`.
def sign(x)
  return(x) ? 1 : -1 if x
  return(x || 0) + 1
end
