#!/usr/bin/env bash
cleanup() { rm -f "$tmpfile"; }
trap cleanup EXIT
trap 'echo "interrupted" >&2; exit 130' INT TERM
trap - HUP
trap '' PIPE
tmpfile=$(mktemp)
for item in alpha beta "gamma delta"; do
  [[ $item == beta ]] && continue
  echo "$item"
done
for arg; do echo "arg: $arg"; done
for (( i = 0; i < 3; i++ )); do echo "$i"; done
n=0
while (( n < 5 )); do
  (( n++ ))
  if (( n == 4 )); then break; fi
done
until [[ $n -le 0 ]]; do n=$(( n - 1 )); done
while true; do break 1; done
PS3="Choose an option: "
select opt in start stop quit; do
  case $opt in
    quit) break ;;
    *) echo "you chose $opt" ;;
  esac
done
select choice; do echo "$choice"; break; done
for f in *.log; do
  [[ -e $f ]] || continue
done
