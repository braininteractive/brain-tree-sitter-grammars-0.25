#!/usr/bin/env bash
coproc WORKER { while read -r line; do echo "got: $line"; done; }
echo "ping" >&"${WORKER[1]}"
read -r reply <&"${WORKER[0]}"
echo "$reply (pid $WORKER_PID)"
coproc cat
coproc NAMED ( sleep 1 )
mapfile -t lines < <(printf '%s\n' one two three)
readarray -d '' -t nul_items < <(printf 'a\0b\0')
mapfile -n 2 -s 1 -O 5 -C callback -c 1 first_two < input.txt
echo "${#lines[@]} lines, last=${lines[-1]}"
IFS=, read -r -a parts <<< "x,y,z"
while IFS= read -r -d '' file; do
  echo "$file"
done < <(find . -type f -print0)
wait "$WORKER_PID"
