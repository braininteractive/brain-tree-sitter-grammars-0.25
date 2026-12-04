#!/usr/bin/env bash
shopt -s extglob
classify() {
  case "$1" in
    start|begin)
      echo "starting"
      ;;
    stop)
      echo "stopping"
      ;&
    cleanup)
      echo "cleanup (also after stop)"
      ;;
    [0-9]*)
      echo "number-like"
      ;;&
    *[0-9])
      echo "ends with digit"
      ;;
    @(yes|y|Y))
      echo "affirmative"
      ;;
    !(*.txt))
      echo "not a txt file"
      ;;
    "quoted pattern" | 'single')
      echo "quoted"
      ;;
    *)
      echo "unknown: $1"
      ;;
  esac
}
for arg in start stop 42 yes notes.md; do classify "$arg"; done
case $OSTYPE in linux*) os=linux ;; darwin*) os=mac ;; *) os=other ;; esac
case "$x" in (a) echo a;; (b) echo b;; esac
