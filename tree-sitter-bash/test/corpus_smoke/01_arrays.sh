#!/usr/bin/env bash
# Indexed arrays
fruits=(apple banana "cherry pie" 'date')
fruits+=(elderberry)
fruits[10]=fig
declare -a numbers=(1 2 3)
echo "${fruits[0]}" "${fruits[-1]}"
echo "count: ${#fruits[@]}"
echo "indices: ${!fruits[@]}"
echo "slice: ${fruits[@]:1:2}"
echo "all: ${fruits[*]}"
echo "length of first: ${#fruits[0]}"
unset 'fruits[1]'
for f in "${fruits[@]}"; do
  printf '%s\n' "$f"
done

# Associative arrays
declare -A colors=([red]="#ff0000" [green]="#00ff00")
colors[blue]="#0000ff"
colors+=([white]="#ffffff" [black]="#000000")
for key in "${!colors[@]}"; do
  echo "$key => ${colors[$key]}"
done
if [[ -v colors[red] ]]; then echo "red is set"; fi
declare -A empty=()
echo "${#colors[@]} colors, ${#empty[@]} empty"

# Arrays with arithmetic subscripts
i=2
numbers[i+1]=4
echo "${numbers[i]} ${numbers[$((i - 1))]}"
local_copy=("${numbers[@]}")
read -r -a words <<< "one two three"
echo "${words[@]/#/pre-}"
