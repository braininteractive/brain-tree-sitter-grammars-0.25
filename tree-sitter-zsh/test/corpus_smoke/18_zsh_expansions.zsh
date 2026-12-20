#!/usr/bin/env zsh
# Parameter expansion: flags, nesting, subscripts and modifiers.
typeset -A colors
colors=(red 31 green 32 blue 34)
colors[yellow]=33
typeset -a parts
parts=(${(s:,:)csv_line})
print -r -- ${(j:, :)parts}
print -r -- ${(k)colors} ${(v)colors} ${(@kv)colors}
print -r -- ${#parts} $#parts ${#${(z)buffer}}
print -r -- ${${file#./}%.zsh} ${file:t} ${file:h:h} $file:r ${file:A}
print -r -- $parts[1] $parts[2,-1] ${parts[(i)beta]} ${parts[(r)g*]}
if (( $+commands[git] )); then
  print git found
fi
print -r -- ${(%):-%n@%m} ${:-fallback} ${(l:8::0:)count}
print -r -- ${~pattern} ${=words} ${^list}.txt
print -r -- ${(M)parts:#a*} ${parts:|excluded} "${(f)$(print -l a b)}"
print -r -- $'tab\tand newline\n' {a..e} {1..9..2} {01..10}
(( total = max(1, 2) + sqrt(16.0) + 1_000 ))
