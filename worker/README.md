# sqour-api: the stats, Feedback and admin Worker

A Cloudflare Worker with a D1 database (`sqour-stats`) that serves the contract in
`../src/net/apiTypes.ts`. Why it exists, and how Admins are recognised, is in `../docs/adr/0003`.
The game keeps working when this API is down.

## Local development

```sh
cd worker
npm install
printf 'DEV_ADMIN_LOGIN=ahmad-zainline1\n' > .dev.vars   # gitignored; lets token "dev" act as that Admin on localhost only
# DEV_ADMIN_LOGIN must also be in ADMIN_GITHUB_LOGINS. If you use another login, add ADMIN_GITHUB_LOGINS=<that login> to .dev.vars, and add ALLOWED_ORIGINS for any preview port other than 3000/4173.
npm run db:migrate:local
npx wrangler dev --port 8787 --test-scheduled
npm run smoke                                            # in another terminal: every endpoint, happy and invalid
```

`npm run typecheck` generates the runtime types (`wrangler types`) and runs `tsc`.

## Bindings and settings (`wrangler.jsonc`)

| Name | Kind | Purpose |
|---|---|---|
| `DB` | D1 database `sqour-stats` | All data. Schema in `migrations/` |
| `REGISTER_LIMITER` | Rate Limiting (3 per 60 s) | Pilot registration and restore, keyed by network; the IP is never stored |
| `ADMIN_GITHUB_LOGINS` | var | Comma-separated GitHub logins allowed into the Admin Dashboard |
| `ALLOWED_ORIGINS` | var | Origins allowed by CORS |
| Cron `10 3 * * *` | trigger | Rolls finished days into `daily_stats`, then deletes raw events older than 90 days |

## Deploy

`.github/workflows/deploy-worker.yml` deploys on pushes to `main` that touch `worker/`. It skips
(with a notice) until the repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exist and
`database_id` in `wrangler.jsonc` is the real id from `wrangler d1 create sqour-stats`.
