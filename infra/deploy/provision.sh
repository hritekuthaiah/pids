#!/usr/bin/env bash
# Create or update the hosted demo and connect GitHub's CD pipeline to it (`make hosted-up`).
# Costs money while the machine runs; `gh workflow run hosted-demo.yml -f action=stop` stops it.
set -euo pipefail
cd "$(dirname "$0")/../.."

stack=${STACK:-pids-hosted}
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
region=$(aws configure get region)
aws sts get-caller-identity > /dev/null

# The machine starts from the images CD published for main, so they must exist first.
sha=$(gh api "repos/$repo/commits/main" --jq .sha)
# shellcheck source=/dev/null
. infra/deploy/images.sh "$sha"
docker manifest inspect "$PIDS_SERVER_IMAGE" > /dev/null \
  || { echo "no public images for main ($sha) yet: wait for the CD workflow to finish"; exit 1; }

parameters=()
if ! aws cloudformation describe-stacks --stack-name "$stack" > /dev/null 2>&1; then
  # Only on creation: an account has one GitHub provider, and this stack may come to own it.
  if aws iam list-open-id-connect-providers --output text | grep -q token.actions.githubusercontent.com; then
    parameters=(--parameter-overrides CreateGitHubProvider=false)
  fi
fi
aws cloudformation deploy --stack-name "$stack" --template-file infra/deploy/hosted-demo.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset ${parameters[@]+"${parameters[@]}"}

output() {
  aws cloudformation describe-stacks --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

# The role trusts only this environment, and the environment opens only to main.
gh api --silent -X PUT "repos/$repo/environments/hosted-demo" --input - <<< \
  '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
gh api "repos/$repo/environments/hosted-demo/deployment-branch-policies" --jq '.branch_policies[].name' \
  | grep -qx main \
  || gh api --silent -X POST "repos/$repo/environments/hosted-demo/deployment-branch-policies" -f name=main

gh variable set AWS_REGION --body "$region"
gh variable set AWS_DEPLOY_ROLE --body "$(output DeployRoleArn)"
gh variable set HOSTED_INSTANCE_ID --body "$(output InstanceId)"
gh variable set HOSTED_DEPLOY_DOCUMENT --body "$(output DeployDocumentName)"
gh variable set HOSTED_URL --body "$(output Url)"
echo "hosted demo: $(output Url)   (logins: make hosted-logins)"
