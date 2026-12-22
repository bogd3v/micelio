# The CI and deploy pipeline

**Kind:** explanation and how-to. Explanation of what runs on every push to `main` and how the images are produced. It describes the reference deployment of this repository; once the instance repository of [ADR 0008](../adr/0008-theme-registry.md) exists, the deployment steps move there and this page keeps the build and publish steps.

Every push to `main` runs `.github/workflows/deploy.yml`:

1. The `check` job: `npm audit` (critical), type check, lint (with `theme:check`), unused exports (`lint:unused`), unit tests with coverage thresholds, licences, the copy of the standard and REUSE
2. Integration tests and Playwright e2e tests, which build with the default theme that `themes.lock.json` pins (`npm run theme:pull -- --frozen` first). The `Performance Budgets` job measures the budgets of `scripts/perf/budgets.json` for every theme of the lock (dynamic, dynamic with the heaviest display font, static; [docs/performance.md](../performance.md)). The core does not run theme admission on its own themes: `theme:check` of the starter is part of `lint`, and the theme repository (`micelio-themes`) calls `.github/workflows/theme-admission.yml` for each theme it publishes (`theme:check` and `theme:pack`, the performance budgets, visual regression and axe; [docs/theme-testing.md](../theme-testing.md))
3. Build the Docker image (`Dockerfile`: Node 22 builder, distroless Node 22 runtime, non-root) and push it to GHCR as `:edge` and `:<short sha>`
4. Ask Dokploy to redeploy the application, which pulls `:edge`

The same job also pushes `ghcr.io/bogd3v/micelio-builder` (target `static`): generates and serves a static site from a container ([docs/operate/static-site.md](../operate/static-site.md#builder-image)).

The pipeline can also be started by hand from the Actions tab (`workflow_dispatch`); on `main` it builds and deploys like a push. Dependabot opens weekly update PRs for npm, the GitHub Actions and the Docker base image.

The server, DNS and reverse proxy (Traefik on Dokploy) are managed with Terraform in the private `bogdev-infra` repository.

## Documentation-only pull requests

A pull request in which every changed file ends in `.md` skips the jobs of `deploy.yml` that read none of them. Its first job, `changes` (`Changed files`), runs `scripts/ci/changed-code.sh <base> <head>` as the base commit has it, which compares the head with its merge base and prints `code=false` only then. One other file is enough for `code=true`: `docs/openapi.json` and every other file under `docs/` that is not Markdown count as code, and so does a code file renamed to `.md`. A push to `main`, a `workflow_dispatch` and a comparison that git cannot make give `code=true` too.

The copy of the script that the pull request brings never runs: it could print `code=false` and skip the jobs that test the pull request's own code. A change to the script therefore decides nothing until it is merged, and a base commit without the script gives `code=true`. This does not guard `deploy.yml` itself: GitHub runs the workflow file of the pull request, so a change to it is reviewed like any other code.

| With `code=false` | Jobs |
| --- | --- |
| Run | `changes`; `check` (lint, the copy of the standard and REUSE read Markdown and generated documents); `E2E Tests (Playwright)`, which passes because its groups were skipped; the other workflows (`contract.yml`, `codeql.yml`, `dco.yml`, `pr-labels.yml`) as on any pull request |
| Skipped | `Integration Tests`, `Playwright Image`, the `E2E … (Playwright)` groups, `E2E Static Site (Playwright)`, `E2E Landing (Playwright)`, `Performance Budgets` and `Docker images (pull request)` |

Every status the ruleset of `main` requires still reports, under the same name: `check / Check`, `E2E Tests (Playwright)`, `Contract Tests`, `dco / Signed-off-by` and `analyze` run, and `Integration Tests`, `E2E Static Site (Playwright)` and `E2E Landing (Playwright)` report as skipped, which satisfies a required check. This is why the workflow uses job conditions and no `paths` filter: a required check of a workflow that a filter skips never reports. `E2E Tests (Playwright)` fails when its groups were skipped for any other reason, a failed `changes` job included.

A test, a script or a build that starts to read a `.md` file in one of the skipped jobs must change `changed-code.sh` with it.

## Shared and local workflows

The checks every Micelio repository runs come from [`micelio-engineering`](https://github.com/bogd3v/micelio-engineering), called with `uses:` and pinned by commit SHA. A job that calls a reusable workflow reports its statuses as `<caller job> / <job name>`, which are the names the ruleset of `main` requires.

| Workflow | Source | Required status |
| --- | --- | --- |
| `deploy.yml`, job `check` | `check.yml` of `micelio-engineering`, with `test-script: test:coverage`, `unused`, `standard` and `reuse` on, no `format:check` (the formatter is the stylistic rules of `@nuxt/eslint`, inside lint) and no build job (every browser job builds) | `check / Check` |
| `dco.yml` | `dco.yml` of `micelio-engineering` | `dco / Signed-off-by` |
| `scorecard.yml` | `scorecard.yml` of `micelio-engineering` | none |
| `add-to-project.yml` | `add-to-project.yml` of `bogd3v/.github` | none |

The rest stays here because it is this repository's own: the integration, e2e, static and landing jobs (the landing job also checks that a page does not depend on the theme) and the image builds of `deploy.yml` (Nuxt builds, the Playwright image, the deployment); `contract.yml` (this repository's suite, which `micelio-cms` also calls); `codeql.yml` (`micelio-engineering` ships no CodeQL workflow; `analyze` stays a required check); `release.yml` (the reusable one has no check of the `cms_line`, of the version in `docs/openapi.json` or that `deploy.yml` passed on the commit); `theme-admission.yml` and `theme-snapshots.yml` (Micelio's theme checks, which theme repositories also call); `static-site.yml` and `pr-labels.yml`.

The ESLint and TypeScript bases come from `@micelio/eslint-config` (`eslint.config.mjs`, prepended to the `@nuxt/eslint` config so that its `eslint-config-prettier` entry does not switch off the stylistic rules) and `@micelio/tsconfig` (the `extends` of every generated `.nuxt/tsconfig.*.json`, set in `nuxt.config.ts`; Nuxt's own options override it). Every TypeScript file belongs to a project the typed lint rules read: the app, server, node and shared projects Nuxt generates (the node one also holds `playwright*.config.ts` and `vitest*.config*.ts`, and the Nitro one the routes of `server/routes/.well-known/`), `test/tsconfig.json` for `test/`, `e2e/` and `scripts/` (the one `npm run typecheck` runs second), and `e2e/tsconfig.json`, `scripts/tsconfig.json` and `modules/tsconfig.json`, which extend it so those rules find their folder. `modules/tsconfig.json` is for the lint only: `npm run typecheck` does not run it, because `vue-tsc -p modules` fails on errors that come from loading the modules outside the node project. The node project checks `modules/*` and `modules/theme/*` and what they import, and `test/tsconfig.json` the files the suites import, plus two the node project does not reach: `modules/theme/install/worker.ts`, which is started by its path, and `modules/theme/specimen/sections.ts`, which only the specimen page imports. `@micelio/prettier-config` is not used: standard, section 15, lets the stylistic rules inside lint be the formatter.

## Raising the theme lock

`.github/workflows/theme-lock.yml` keeps `themes.lock.json` up to date: a new version of a theme with code reaches a site only with a new image ([ADR 0009](../adr/0009-theme-delivery-at-runtime.md), section 4). It runs weekly, on Mondays, and by hand from the Actions tab (`workflow_dispatch`); both work on `main`.

It runs `scripts/ci/raise-theme-lock.ts`, which raises each theme the lock already pins from a registry to the newest version this core can install, with the checks of `theme:add`. It adds no theme and removes none, never lowers a version and leaves an entry from a file as it is. A theme other than the default whose newest version has no code is not raised; the pull request lists it, and a person takes it out of the lock. When the registry cannot be read or a package does not verify, the run fails, the lock is not written and nothing is opened.

When the lock changed, `scripts/ci/theme-lock-pr.sh` commits it on `chore/theme-lock`, made again from `main`, force-pushes that branch and opens `chore(themes): raise the lock` as the Micelio bot, or updates the open pull request of the branch. That pull request goes through the same checks as any change to the lock, and the maintainer merges it or closes it. A closed one that is still outdated is followed by a new one at the next run. Nobody else pushes to the branch: the next run would drop the commit, and `dco / Signed-off-by`, which skips the bot, would fail on the bot's commit.

The workflow never merges and never pushes to `main`. Its `GITHUB_TOKEN` only reads. The bot's token (`MICELIO_BOT_CLIENT_ID`, `MICELIO_BOT_PRIVATE_KEY`; this repository, `contents` and `pull-requests` write) is made after the dependencies are installed, with no install script, and after the raise, and only the pull request step reads it.

## Code scanning

`.github/workflows/codeql.yml` runs CodeQL (`javascript-typescript`, `build-mode: none`) on pull requests to `main`, on pushes to `main`, weekly and by hand. It is apart from `deploy.yml`, so it never slows `deploy`, and its `analyze` check is a required check of `main`. Results appear in code scanning; an alert is fixed in its own pull request or dismissed with its reason, which is also recorded in [the Scorecard record](../security/scorecard.md) or in [the accepted risks](../security.md#accepted-risks).

## The Node base image

The `Dockerfile` pulls `node:22.23-slim` (pinned by digest, see below) from Docker Hub, which rate-limits anonymous pulls (`429 Too Many Requests` failed two builds of `main` before the deploy). The two image jobs (`build-and-push` and `build-builder`) therefore run the `node-base` action (`.github/actions/node-base`, `scripts/ci/resolve-node-base.sh`, which uses the generic `scripts/ci/mirror-image.sh`, also used for the Postgres of [the contract tests](contract-tests.md)) after logging in to GHCR:

1. It reads the reference of the first `FROM node:` line of the `Dockerfile`, tag and digest, so a Dependabot bump of the base image needs no change here.
2. If `ghcr.io/<owner>/node:<tag>-<digest hex>` does not exist, it copies the multi-architecture image there from the digest with `docker buildx imagetools create`, using the workflow's own `GITHUB_TOKEN` (no secret to add). This is the only contact with Docker Hub, once per tag and digest. The name holds the digest and is never moved, so a rerun of an older commit pulls its own base layers, and checking the copy needs GHCR only.
3. It gives `build-push-action` a `build-contexts` entry that replaces `node:<tag>@sha256:<digest>` with the copy. BuildKit matches the context by the full reference, digest included. The `Dockerfile` stays unchanged, so local builds and forks keep using Docker Hub.

If the copy or the lookup fails, the entry is empty and the build uses Docker Hub as before, with a warning in the log. The `images` job of `deploy.yml` (`Docker images (pull request)`), which builds the site image and the `static` target with Docker on every pull request that is not [documentation-only](#documentation-only-pull-requests) and publishes nothing (`push: false`, no `cache-to`), runs the same action without a GHCR login: the copy is then unavailable and its builds pull from Docker Hub. The copy is a package of the owner: make it public in the package settings if forks or other repositories must pull it.

### Base image digests

Every `FROM` line of the `Dockerfile` carries a tag for readers and the digest of the multi-architecture index (`FROM node:22.23-slim@sha256:… AS builder`), so two builds of one commit start from the same base layers. The tag of the Node image matches the major in `.nvmrc`. Dependabot's `docker` ecosystem (`.github/dependabot.yml`, weekly) proposes a bump of tag and digest together as a `chore(docker)` pull request; a Node major bump is ignored there and is done by hand with `.nvmrc`. To pin by hand, read the index digest with `docker buildx imagetools inspect <image>:<tag> --format '{{ .Manifest.Digest }}'`.

## Static sites

A `static` or `landing` site is built by `.github/workflows/static-site.yml` on every publish in Strapi and deployed to Cloudflare Pages; it only runs where `STATIC_SITE_ENABLED` is `true`. Setup, variables, tokens and rollback: [docs/operate/static-site.md](../operate/static-site.md).

## Environment variables in production

Set the variables from `.env.example` in the production environment (Dokploy) with their `NUXT_*` names. The image is built in GitHub Actions without any of them, so a plain name like `STRAPI_API_TOKEN` leaves the token empty and every Strapi call goes out without it. The server logs a warning at startup for each required value that is missing, and another one listing the optional values left empty (media host, fediverse).
