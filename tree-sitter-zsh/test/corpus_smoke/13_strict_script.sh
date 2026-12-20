#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'
shopt -s inherit_errexit

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &> /dev/null && pwd)"
readonly LOG_FILE="${LOG_FILE:-/tmp/deploy.log}"
VERBOSE=0

log() {
  local level=$1; shift
  printf '%s [%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$level" "$*" | tee -a "$LOG_FILE" >&2
}

die() { log ERROR "$*"; exit 1; }

usage() {
  cat <<USAGE
Usage: ${0##*/} [-v] [-e ENV] <target>
USAGE
}

parse_args() {
  local OPTIND opt
  while getopts ":ve:h" opt; do
    case $opt in
      v) VERBOSE=1 ;;
      e) ENVIRONMENT=$OPTARG ;;
      h) usage; exit 0 ;;
      :) die "option -$OPTARG needs an argument" ;;
      \?) die "unknown option -$OPTARG" ;;
    esac
  done
  shift $(( OPTIND - 1 ))
  TARGET=${1:?target required}
}

main() {
  parse_args "$@"
  command -v git > /dev/null || die "git not found"
  local -a hosts
  mapfile -t hosts < <(grep -v '^#' "$SCRIPT_DIR/hosts.txt" || true)
  for host in "${hosts[@]}"; do
    if ! ssh -o BatchMode=yes "$host" true 2> /dev/null; then
      log WARN "skipping $host"
      continue
    fi
    (( VERBOSE )) && log INFO "deploying to $host"
    rsync -az --delete "$SCRIPT_DIR/dist/" "$host:/srv/${TARGET}/" || die "rsync failed for $host"
  done
  log INFO "done (${#hosts[@]} hosts, env=${ENVIRONMENT:-prod})"
}

main "$@"
