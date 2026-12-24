# GitHub project config

## Required CI checks (branch protection)

Workflow: [`.github/workflows/ci.yml`](workflows/ci.yml)

| Check name | Job |
|---|---|
| `Backend` | lint, types, import-linter, Alembic head gate, unit + integration tests |
| `Frontend` | ESLint, Prettier, `tsc`, unit tests, Next.js build, axe shell a11y |
| `Docker` | backend image build |

These exact names must be listed as **required status checks** on `main`.

Local parity: `make ci` (needs Docker for the image build, and a reachable Postgres for integration tests — e.g. `docker compose up -d db`).

## Workflow hardening notes

- `permissions.contents: read` — least-privilege `GITHUB_TOKEN`
- Third-party Actions pinned to commit SHAs (version tags in comments)
- Docker layer cache: read on PRs, write only on `push` (reduces untrusted PR cache poisoning risk)
- CI Postgres credentials are throwaways for the ephemeral service container only — do not reuse for cloud/shared environments
- CI jobs stay on GitHub-hosted `ubuntu-latest`. Do not move `pull_request` jobs to the self-hosted runner: this repository is public.

## Homelab production deploy

Workflow: [`.github/workflows/deploy-prod.yml`](workflows/deploy-prod.yml)

After CI succeeds on a **push to `main`**, the `Deploy` job runs on the self-hosted runner `aperture-ct108` and rebuilds the Compose project `aperture-prod` in `/home/chirag/aperture-prod`. Maintainers can also start **Deploy production** by hand (`workflow_dispatch`).

- Trigger is `workflow_run` on CI, plus manual dispatch. There is no `pull_request` trigger and no PR preview deploy.
- The job checks out only a SHA that is the current tip of `origin/main`.
- Production secrets stay in the host `.env` (`chmod 600`). They are not stored in GitHub Actions.
- API containers still run `alembic upgrade head` on start (`backend/docker/start.sh`).
- Fork pull-request workflows should require approval for **all outside collaborators**, not only first-time contributors.

## Branch protection on `main` (P0.3)

Target settings (public repo / GitHub Free):

- Require a pull request before merging
- Require status checks to pass: `Backend`, `Frontend`, `Docker`
- Require branches to be up to date before merging
- Require conversation resolution before merging
- Do not allow bypassing the above settings (includes administrators)
- Block force pushes
- Block deletions
- Required approving reviews: 0 (solo-maintainer; PR still required)

CODEOWNERS is intentionally omitted for now (single-maintainer).

## Templates

- Pull request: [`PULL_REQUEST_TEMPLATE.md`](PULL_REQUEST_TEMPLATE.md)
- Issues: [`ISSUE_TEMPLATE/`](ISSUE_TEMPLATE/)
