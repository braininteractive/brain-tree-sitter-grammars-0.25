#!/usr/bin/env bash
greet() {
  local name="${1:-world}"
  echo "Hello, $name"
}

function shout {
  local -u upper="$1"
  echo "$upper!"
}

function both_styles() {
  return 0
}

swap() {
  local -n left=$1 right=$2
  local tmp=$left
  left=$right
  right=$tmp
}

in_subshell() (
  cd /tmp || exit 1
  pwd
)

factorial() {
  local n=$1
  if (( n <= 1 )); then echo 1; return; fi
  echo $(( n * $(factorial $(( n - 1 ))) ))
}

counter() {
  declare -g COUNT=$(( ${COUNT:-0} + 1 ))
  local -r readonly_local=1
  local -a list=(x y)
  local -A dict=([a]=1)
  export EXPORTED=yes
  readonly CONST=1
  typeset -i num=3
}

a=1 b=2
swap a b
greet "$(shout bash)"
factorial 5
both_styles && echo ok
declare -f greet > /dev/null
declare -F
unset -f shout
