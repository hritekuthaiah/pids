#!/usr/bin/env bash
# Point compose at the images CD published for one commit: `. infra/deploy/images.sh <sha>`
export PIDS_DB_IMAGE="ghcr.io/hritekuthaiah/pids-postgres:$1"
export PIDS_SERVER_IMAGE="ghcr.io/hritekuthaiah/pids-server:$1"
export PIDS_CONSOLE_IMAGE="ghcr.io/hritekuthaiah/pids-console:$1"
