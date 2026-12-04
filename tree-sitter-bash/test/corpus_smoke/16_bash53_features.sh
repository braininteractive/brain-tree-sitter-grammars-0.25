#!/usr/bin/env bash
# Bash 5.3 (2025): command substitution in the current shell, ${ cmd; },
# and the REPLY-valued form, ${| cmd; }.
counter=0
bump() { (( counter++ )); echo "$counter"; }
value=${ bump; }
echo "value=$value counter=$counter"
now="${ date +%s; }"
listing=${
  printf '%s\n' one
  printf '%s\n' two
}
greeting=${| REPLY="hello from valsub"; }
upper=${| printf -v REPLY '%s' "${greeting^^}"; }
echo "${ echo nested "${| REPLY=inner; }"; }"
echo "${missing:-${ echo fallback; }}"

# Other 5.3 additions that need no new syntax
GLOBSORT=-mtime
source -p "$HOME/lib:/usr/share/lib" helpers.sh
read -E -p "Edit me: " line
compgen -V completions -W "alpha beta" -- a
echo "${completions[@]}"
shopt -s array_expand_once
echo "${BASH_MONOSECONDS:-}" "${BASH_TRAPSIG:-}"
