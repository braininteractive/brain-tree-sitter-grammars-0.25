# `=` (not `==`) with a glob that mixes quoted parts, and a regex with a quoted part.
[[ "$out" = *"carriage returns"* ]]
[[ "$v" =~ "git version "([^ ]*).* ]]
