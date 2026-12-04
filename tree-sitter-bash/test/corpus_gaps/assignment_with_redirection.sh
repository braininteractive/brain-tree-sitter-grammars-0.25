# An assignment with redirections and no command name.
if out=$(cmd) >/dev/null 2>&1; then echo ok; fi
until out=$(cmd) >/dev/null || [ "$n" -eq 3 ]; do n=$((n + 1)); done
