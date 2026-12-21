#!/usr/bin/env bash
# Runs on the hosted-demo machine (as root, through SSM): put one commit of `main` live.
# If the new version does not come up healthy, the previous one is put back and the
# deployment fails. Its output lands in a public CI log, so it must never print .env.
set -euo pipefail

compose() {
  docker compose -f docker-compose.yml -f infra/deploy/compose.hosted.yml --profile app "$@"
}

bring_up() {
  # chained, not left to `set -e`, which is off inside the `if` that calls this
  # shellcheck source=/dev/null
  git checkout --quiet --detach --force "$1" \
    && . infra/deploy/images.sh "$1" \
    && compose pull --quiet db redis mqtt migrate console caddy \
    && compose up -d --no-build --wait --wait-timeout 300 --remove-orphans
}

main() {
  local sha=$1 previous
  export HOME=/root # SSM runs without one, and git and docker want it
  cd /opt/pids
  # shellcheck source=/dev/null
  set -a && . ./.env && . ./host.env && set +a

  git fetch --quiet origin main
  git merge-base --is-ancestor "$sha" origin/main || { echo "$sha is not on main"; exit 1; }
  previous=$(cat deployed 2>/dev/null || true)

  if bring_up "$sha"; then
    echo "$sha" > deployed
    compose exec -T api pids-admin reset-site --site site-alpha > /dev/null # a clean slate
    docker image prune --all --force --filter "until=72h" > /dev/null
    echo "live: $sha at https://$SITE_ADDRESS"
    return
  fi

  echo "::error::$sha did not come up healthy"
  compose ps --format '{{.Service}} {{.Status}}'
  if [ -n "$previous" ]; then
    echo "putting $previous back"
    bring_up "$previous"
  fi
  exit 1
}

# Read whole before running: the checkout above replaces this very file.
main "$@"
exit
