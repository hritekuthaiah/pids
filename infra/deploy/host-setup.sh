#!/usr/bin/env bash
# First boot of the hosted-demo machine (called by the CloudFormation user data).
#   host-setup.sh <public host name> <parameter name that keeps .env>
# The secrets are generated here and kept in Parameter Store, encrypted, so a replaced
# machine keeps its logins and nobody has to handle them.
set -euo pipefail
cd /opt/pids

echo "SITE_ADDRESS=$1" > host.env

umask 077
if ! aws ssm get-parameter --name "$2" --with-decryption --query Parameter.Value --output text > .env 2> /dev/null; then
  rm -f .env
  make env
  sed -i -e '/^#/d' -e '/^$/d' .env
  aws ssm put-parameter --name "$2" --type SecureString --value file://.env > /dev/null
fi

infra/deploy/host-deploy.sh "$(git rev-parse HEAD)"
