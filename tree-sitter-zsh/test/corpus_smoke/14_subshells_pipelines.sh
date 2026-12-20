#!/usr/bin/env bash
( cd /tmp && ls ) > listing.txt
{ echo "group"; date; } | wc -l
! grep -q pattern file.txt && echo "negated pipeline"
time ls -l | sort -k5 -n | tail -n 3
time -p sleep 0
sleep 1 &
pid=$!
sleep 2 & sleep 3 &
wait -n
wait -p finished_pid
wait "$pid"
false || true
true && echo yes || echo no
cmd1 | cmd2 |& cmd3
result=$(ls | head -n 1)
outer=$( (echo inner subshell) )
echo "$( { echo grouped; } )"
(
  set -x
  export SCOPED=1
)
jobs -l
disown -a
