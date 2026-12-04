#!/usr/bin/env bash
single='no $expansion or \escapes here'
double="expands $HOME and ${USER:-nobody} and \$escaped and \"quotes\""
ansi=$'tab\tnewline\nquote\'backslash\\hex\x41octal\101bell\a'
locale=$"Translatable message for $USER"
concat="prefix-"'single'"-suffix"$'\n'
nested="outer $(echo "inner $(echo "deepest $(date +%s)")") done"
backticks="legacy `uname -s` substitution"
arith_in_string="sum is $(( 1 + 2 ))"
multi_line="line one
line two with $single"
escaped_newline="continued \
line"
empty="" also_empty=''
dollar_at_end="price is 5\$"
glob_literal="*.txt"
printf '%s\n' "$single" "$double" "$ansi" "$locale" "$concat"
printf "%-10s|%5d|\n" "name" 42
echo "${double:0:7}"
echo "$nested" "$backticks" "$arith_in_string" "$multi_line" "$escaped_newline"
echo 'it'\''s quoted'
echo "array in string: ${BASH_VERSINFO[*]}"
