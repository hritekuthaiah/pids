# Hosted demo runbook

A public HTTPS copy of the console with simulated intruders (PLT-12, ADR-0015). The
live-camera demo does not use it: that runs on the laptop ([demo-day.md](demo-day.md)).

## Set it up once

You need an AWS account, the AWS CLI, `gh` signed in as the repository owner, and at
least one finished **CD** run on `main` (it publishes the images).

```bash
aws login
make hosted-up       # about ten minutes; prints the address
make hosted-logins   # writes the generated logins to .env.hosted
```

This creates one `t4g.small` machine, a fixed address and a 20 GB disk, and tells GitHub
where to deploy. **It costs money while it runs**, and a little for the disk and address
while it is stopped.

If `hosted-up` says there are no *public* images, open each package under the repository's
**Packages**, and set its visibility to public: the machine pulls them without a login.

## On the day

GitHub → **Actions** → **Hosted demo** → **Run workflow** → `start`. When it finishes, the
current `main` is live with a clean alert log. Run it again with `stop` afterwards.

## What happens on a merge to `main`

1. The **CD** workflow runs every CI check again, including the browser tests.
2. It publishes the images, tests them in a browser, and deploys them if the machine is
   running. A stopped machine picks the version up at its next start.
3. If the new version is not healthy within five minutes, the machine goes back to the
   previous one and the run fails.

## When something is wrong

- **The deployment failed:** the *Deploy* step shows the last lines from the machine.
- **Look around on the machine:** EC2 console → the instance → **Connect** → **Session
  Manager**, then `cd /opt/pids && sudo docker ps`.
- **Go back to an older version:** revert the change on `develop` and release it.

## Remove it

```bash
aws cloudformation delete-stack --stack-name pids-hosted
aws ssm delete-parameter --name /pids-hosted/env
gh variable delete HOSTED_INSTANCE_ID   # CD then stops at the published images
```
