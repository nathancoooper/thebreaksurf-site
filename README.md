<img src="docs/banner.svg" alt="The Break Surf" width="100%">

# The Break Surf

The Break Surf shop and admin panel: one Next.js app serving the public storefront and the admin panel from a single image and one MariaDB database.

| | |
|---|---|
| **Live** | `https://thebreaksurf.co.uk` · admin at `https://admin.thebreaksurf.co.uk` (Vault SSO) |
| **Repo** | `https://github.com/nathancoooper/thebreaksurf-site` |
| **Runtime** | Node 20 (Docker), Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, MariaDB 11 |
| **Build** | `npm ci && npm run build` |
| **Deploy** | On the KVM2 VPS: `docker compose build web admin && docker compose up -d web admin` — nginx needs `--force-recreate nginx` after config edits |

## Documentation

- [Plans](docs/plans.md) — living record of decisions, deferrals and landmines
- [Migration](docs/migration.md) — D1 → MariaDB history
- [CI/CD](docs/cicd.md) — build and deploy flow
- [Server setup](docs/server-setup.md) — the production host
- [File conventions](docs/file-conventions.md) — where things belong
- [Legacy D1 schema](docs/legacy-d1-schema.sql) — old Cloudflare D1 shapes, reference only

Deeper architecture notes and history live in [`AGENTS.md`](AGENTS.md).

## Layout

- `app/(site)` — public pages; `app/admin` — admin panel; `app/api` — both surfaces' API routes
- `lib/` — db, dataCache, auth/Vault, email/Nightmail, ERPNext, Stripe, R2
- `proxy.ts` — admin session gate, maintenance mode and public cache headers
- `infra/` — server watchdog units
