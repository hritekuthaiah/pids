# ADR-0015: develop → main, and one small machine for the hosted demo

- **Status:** Accepted
- **Date:** 2026-12-22
- **Requirements:** PLT-12

## Context

Every branch used to merge straight into `main`, and nothing was deployed. A deployment
needs a branch that means "approved to go live", and a place to run: the stack is six
long-running services with a database, a broker and WebSockets, so static or serverless
hosting does not fit it. It is needed for demo days, on a student budget.

## Decision

**Branches.** Work branches from `develop` and merges back into it with **rebase**.
`develop` merges into `main` with a **merge commit** once the owner approves it. A rebase
there would rewrite the commits, and the two branches would conflict at the next release.
`main` takes nothing else except release-please's own pull request. Branch protection
applies to administrators too, and the *Branch flow* check refuses other sources.

**Continuous deployment.** A push to `main` that passes CI publishes arm64 images to
GHCR, tagged with the commit. The UI tests run again against those published images, then
the same commit goes live. What is tested is what is deployed: nothing is built on the host.

**Hosting.** One arm64 EC2 machine runs the compose stack with Caddy in front for HTTPS,
described by `infra/deploy/hosted-demo.yaml`. It can be stopped between demos. If a new
version does not come up healthy, the machine puts the previous one back.

**Access.** GitHub signs in to AWS with a short-lived token (OIDC) that only the
`hosted-demo` environment can get, and only `main` can use that environment. The role can
start and stop that machine and run one script with a commit id. There is no SSH, no AWS
key in GitHub, and the logins are generated on the machine and kept encrypted in
Parameter Store.

## Consequences

- The hosted demo shows **simulated** intruders on `site-alpha`. The edge node stays next
  to its camera (ADR-0006), so the live-camera demo still runs on the laptop.
- A release is two merges: `develop` → `main`, then `main` back into `develop`, so that
  `develop` holds the merge commit and the changelog. `make release-pr` and
  `make sync-develop` open them.
- One machine means a few seconds of downtime per deployment and no failover: fine for a
  demo, not for a real site.
- Ports 80 and 443 are open to the internet. Sign-in is rate limited, and there are no
  default passwords.

## Alternatives considered

- **ECS or Kubernetes with a managed database and broker:** several times the cost and
  parts, for a demo that is off most of the time.
- **A self-hosted GitHub runner on the demo laptop:** on a public repository, a pull
  request from a stranger could run code on it.
