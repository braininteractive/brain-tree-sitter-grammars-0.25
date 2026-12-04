#!/usr/bin/env bash
# Bash 5.1/5.2 era features
shopt -s patsub_replacement
s="hello world"
echo "${s//o/[&]}"
declare -A assoc=([one]=1 [two]=2)
echo "${assoc[@]@K}"
echo "${assoc[@]@k}"
echo "${s@U} ${s@u} ${s@L}"
printf -v padded '%05d' 42
echo "$padded"
wait -p which_job -n
echo "$EPOCHSECONDS $EPOCHREALTIME $SRANDOM"
echo "${BASH_ARGV0:-}"
declare -n alias_ref=s
echo "$alias_ref"
unset -n alias_ref
local_var_inherit() { local -; set +e; }
mapfile -t -d ',' fields <<< "a,b,c"
echo "${fields[@]}"
