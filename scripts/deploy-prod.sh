#!/usr/bin/env bash
# Rebuild the homelab production Compose stack from a commit already on main.
# Secrets stay in $APERTURE_PROD_DIR/.env on the host. This script never prints them.
#
# Usage:
#   DEPLOY_SHA=<40-char-sha> ./scripts/deploy-prod.sh
#   ./scripts/deploy-prod.sh --check
set -euo pipefail

PROD_DIR="${APERTURE_PROD_DIR:-/home/chirag/aperture-prod}"
COMPOSE_PROJECT="aperture-prod"
COMPOSE_FILE="docker-compose.prod.yml"
LOCK_FILE="${APERTURE_PROD_LOCK:-/tmp/aperture-prod-deploy.lock}"
WEB_URL="http://127.0.0.1:3100/"
READY_URL="http://127.0.0.1:3100/api/proxy/health/ready"
CHECK_ONLY=0

usage() {
  echo "Usage: $0 [--check]" >&2
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --check)
      CHECK_ONLY=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      usage
      exit 1
      ;;
  esac
done

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

compose() {
  docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" --env-file .env "$@"
}

http_code() {
  curl -sS -m 15 -o /dev/null -w '%{http_code}' "$1" || true
}

wait_for_http() {
  local url="$1"
  local expect="$2"
  local attempts=0
  local max_attempts=30
  local code=""
  until [[ "$code" == "$expect" ]]; do
    attempts=$((attempts + 1))
    code="$(http_code "$url")"
    if [[ "$code" == "$expect" ]]; then
      return 0
    fi
    if [[ "$attempts" -ge "$max_attempts" ]]; then
      echo "Timed out waiting for $url to return $expect (last status: ${code:-none})" >&2
      return 1
    fi
    sleep 2
  done
}

require_cmd git
require_cmd docker
require_cmd curl
require_cmd flock

if [[ ! -d "$PROD_DIR/.git" ]]; then
  echo "Production checkout is missing: $PROD_DIR" >&2
  exit 1
fi

cd "$PROD_DIR"

if [[ ! -f .env ]]; then
  echo "Missing $PROD_DIR/.env" >&2
  exit 1
fi

if [[ ! -f "$COMPOSE_FILE" && "$CHECK_ONLY" -eq 0 ]]; then
  echo "Missing $PROD_DIR/$COMPOSE_FILE" >&2
  exit 1
fi

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  echo "prod_dir=$PROD_DIR"
  echo "branch=$(git rev-parse --abbrev-ref HEAD)"
  echo "head=$(git rev-parse HEAD)"
  echo "env_present=yes"
  echo "compose_file=$([[ -f $COMPOSE_FILE ]] && echo yes || echo no)"
  compose ps
  echo "web_status=$(http_code "$WEB_URL")"
  echo "ready_status=$(http_code "$READY_URL")"
  exit 0
fi

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "Another production deploy is already running" >&2
  exit 1
fi

TARGET_SHA="${DEPLOY_SHA:-}"
if [[ -z "$TARGET_SHA" ]]; then
  git fetch origin main
  TARGET_SHA="$(git rev-parse origin/main)"
fi

if [[ ! "$TARGET_SHA" =~ ^[0-9a-f]{40}$ ]]; then
  echo "DEPLOY_SHA must be a full 40-character git SHA" >&2
  exit 1
fi

echo "Fetching origin/main"
git fetch origin main

if ! git merge-base --is-ancestor "$TARGET_SHA" origin/main; then
  echo "Refusing to deploy $TARGET_SHA because it is not on origin/main" >&2
  exit 1
fi

MAIN_SHA="$(git rev-parse origin/main)"
if [[ "$TARGET_SHA" != "$MAIN_SHA" ]]; then
  echo "Skipping $TARGET_SHA because origin/main is now $MAIN_SHA"
  exit 0
fi

echo "Updating $PROD_DIR to $TARGET_SHA"
# The live clone may still have the pre-git local Compose files. Drop tracked
# edits and untracked leftovers, but keep ignored files such as .env.
git reset --hard HEAD
git clean -fd
git checkout -B main "$TARGET_SHA"

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "Missing $PROD_DIR/$COMPOSE_FILE after checkout" >&2
  exit 1
fi

echo "Rebuilding $COMPOSE_PROJECT"
compose up -d --build --remove-orphans --wait --wait-timeout 300

echo "Checking loopback health"
wait_for_http "$READY_URL" "200"
wait_for_http "$WEB_URL" "200"

echo "Deployed $(git rev-parse --short HEAD) to $COMPOSE_PROJECT"
compose ps

# Keep disk usable on the 32G CT. Do not prune volumes.
docker image prune -f >/dev/null
