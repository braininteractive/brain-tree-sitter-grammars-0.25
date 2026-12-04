#!/usr/bin/env bash
version="5.2.15"
if [[ $version =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "major=${BASH_REMATCH[1]} minor=${BASH_REMATCH[2]}"
fi
re='^[a-z]+@[a-z]+\.[a-z]{2,}$'
email="dev@example.org"
[[ $email =~ $re ]] && echo "valid email"
[[ -f /etc/passwd && -r /etc/passwd ]] || echo "cannot read"
[[ ! -d /nonexistent ]] && echo "missing dir"
[[ $version == 5.* ]] && echo "bash 5"
[[ $version != 4.* || -z "$version" ]] && echo "not bash 4"
[[ -n ${HOME:-} && $HOME = /* ]] && echo "absolute home"
[[ a < b ]] && echo "string compare"
[[ 10 -gt 9 && 3 -le 3 ]] && echo "numeric compare"
[[ -v PATH ]] && echo "PATH is set"
[[ ( -e /tmp ) && ! ( -L /tmp ) ]] && echo "grouping"
[ -z "$EMPTY" ] && echo "test builtin"
test -x /bin/sh && echo "executable"
if [[ -s file.txt ]]; then
  echo "non-empty"
elif [[ -e file.txt ]]; then
  echo "empty"
else
  echo "absent"
fi
