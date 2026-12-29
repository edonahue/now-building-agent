# Phase 3 control plane

This is the Vercel-specific, read-only operational shell around the portable
core in `../../src`. It is deliberately a separate application: the core has
no Vercel, Blob, Connect, scheduler, credential, or target-site dependency.

## Implemented behavior

- Vercel Cron invokes `GET /api/cron/daily` at 10:15 UTC, with an exact
  `CRON_SECRET` bearer check.
- A read-only GitHub REST collector handles bounded pagination and turns API
  responses into portable facts before handing them to the core.
- The observer uses the enabled entries in `src/policy/repositories.ts` and
  scans a rolling 7-day window by default. A merged pull request accounts for
  its merge SHA and commits in that window so that its members are not also
  treated as standalone work.
- A successful quiet run is distinct from a partial or total outage. When
  every source fails, the observer reports `failed` without an observation
  timestamp. If some sources succeed, it reports `degraded` and keeps their
  observations.
- A repeated or overlapping run collects and drafts in memory. It has no
  GitHub or website write capability.
- Model drafting is opt-in (`NOW_BUILDING_DRAFT_ENABLED=1`) and not wired into
  the route yet. Default deployments therefore do **not** make model calls.
- A small, private, sanitized health record is the only proposed durable
  operational state. It contains counts and status, never repository prose,
  draft copy, GitHub tokens, model prompts, or a Healthchecks URL.
- `/api/health` requires its separate bearer secret and returns no cached
  response.

## Deployment prerequisites (not provisioned by this repository)

1. Create a separate Vercel project with **Root Directory** set to
   `apps/control-plane` and Application Preset set to **Other**. The root
   portable package is not a Vercel application and must not be deployed.
   Include the parent source files in the build. The configured install command
   installs both lockfiles because the functions import the shared TypeScript
   core and that core resolves its dependencies from the repository root.
2. Connect a **private** Vercel Blob store. The included adapter uses
   `@vercel/blob` with managed OIDC; do not pass or persist a Blob token in
   application code.
3. Configure a Vercel Connect GitHub connector named
   `now-building-readonly` with read access only to the four allowlisted public
   repositories. The included adapter requests a short-lived token per run;
   grant Contents and Pull requests read access. The observer requests an
   ephemeral credential once per reconciliation. Keep this connector read-only.
4. Create one Healthchecks.io daily monitor with a 24-hour period and six-hour
   grace. Set its secret ping URL only as `HEALTHCHECKS_PING_URL`.
5. Set `CRON_SECRET` and `NOW_BUILDING_HEALTH_SECRET` as different Vercel
   environment secrets. Keep `NOW_BUILDING_DRAFT_ENABLED` absent or `0` until
   the Phase 2 evaluation corpus is explicitly approved for scheduled use.

Until items 2–4 are complete, the configured platform SDKs fail closed.
Nothing is silently downgraded to a long-lived GitHub credential or public
health endpoint.

## Hosted preview trial

Link the read-only GitHub connector and set the two bearer secrets for
Preview. Send an authenticated `POST /api/cron/daily` to a Preview deployment.
It returns counts and per-source outcomes, using an in-memory heartbeat and no
external monitor. Preview GET requests never start a trial. The Production
cron continues to require Blob and Healthchecks.

## Required runtime configuration

| Name                         | Purpose                                   |
| ---------------------------- | ----------------------------------------- |
| `CRON_SECRET`                | Authorizes the scheduled route.           |
| `NOW_BUILDING_HEALTH_SECRET` | Authorizes the health endpoint.           |
| `HEALTHCHECKS_PING_URL`      | Secret external-monitor ping URL.         |
| `NOW_BUILDING_WINDOW_HOURS`  | Optional 24–336 hour window; default 168. |
| `NOW_BUILDING_DRAFT_ENABLED` | Optional `1`; disabled by default.        |

`GITHUB_API_BASE_URL` is test-only configuration for a GitHub-compatible
endpoint. Production stays on `https://api.github.com`.
