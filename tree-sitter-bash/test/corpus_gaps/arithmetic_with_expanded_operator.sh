# The operator of an arithmetic command comes from a variable, expanded first.
cond="> 10"
((pct $cond)) && echo high
(( $count $op 2 ))
