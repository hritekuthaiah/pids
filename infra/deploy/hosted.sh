#!/usr/bin/env bash
# Drive the hosted demo from CI or a laptop signed in to AWS.
#   hosted.sh start | stop | status | deploy <sha>
# Needs HOSTED_INSTANCE_ID, HOSTED_DEPLOY_DOCUMENT and HOSTED_URL (GitHub variables;
# `make hosted-up` sets them).
set -euo pipefail

instance=${HOSTED_INSTANCE_ID:?run make hosted-up first}

state() {
  aws ec2 describe-instances --instance-ids "$instance" \
    --query 'Reservations[0].Instances[0].State.Name' --output text
}

# An instance can be running well before its agent accepts commands.
wait_until_reachable() {
  for _ in $(seq 1 60); do
    curl --fail --silent --output /dev/null --max-time 5 "$HOSTED_URL/healthz" && return
    sleep 5
  done
  echo "::error::$HOSTED_URL did not answer within five minutes"
  exit 1
}

case "${1:-}" in
  status) state ;;

  start)
    aws ec2 start-instances --instance-ids "$instance" > /dev/null
    aws ec2 wait instance-status-ok --instance-ids "$instance"
    wait_until_reachable
    echo "running: $HOSTED_URL"
    ;;

  stop)
    aws ec2 stop-instances --instance-ids "$instance" > /dev/null
    aws ec2 wait instance-stopped --instance-ids "$instance"
    echo "stopped"
    ;;

  deploy)
    command=$(aws ssm send-command --instance-ids "$instance" \
      --document-name "${HOSTED_DEPLOY_DOCUMENT:?}" --parameters "Sha=$2" \
      --query Command.CommandId --output text)
    status=Pending
    while [[ $status =~ ^(Pending|InProgress|Delayed)$ ]]; do
      sleep 10
      status=$(aws ssm get-command-invocation --command-id "$command" --instance-id "$instance" \
        --query Status --output text)
    done
    aws ssm get-command-invocation --command-id "$command" --instance-id "$instance" \
      --query '[StandardOutputContent,StandardErrorContent]' --output text | tail -n 40
    [ "$status" = Success ] || { echo "::error::deployment ended as $status"; exit 1; }
    wait_until_reachable
    ;;

  *) sed -n '2,5p' "$0"; exit 2 ;;
esac
