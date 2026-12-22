# Plans

Living memory for work on this site: what's decided, what's deliberately
deferred, and what will bite whoever touches it next.

Keep it short and current. Move items between sections as they change; when
something is deferred, record **why** and **who decided it** so it can be
revisited rather than re-litigated. Add new work as a bullet under the right
section instead of rewriting the file.

Last updated: 2026-09-16

---

## Current focus

Nothing in flight. The DTF nesting and design-library work is built, deployed
and verified (see *Landed* below).

## Next up

- **DTF.UK compliance check** — export is currently sRGB; their spec asks for
  CMYK. See deferred #1 before doing anything about it.
- **Staple Tee artwork at full resolution** — see deferred #5; needs a
  re-export from `Artwork Sizing.afdesign`, not a code change.

## Planned: split operational pages out of admin into ops

The end state is a clean division of labour:

- **`admin.thebreaksurf.co.uk`** — public-site content only. Adding, editing and
  creating context that ends up on the public site: images, articles, events,
  products, promotions, heroes, reviews, university pages.
- **`ops.nathanjohncooper.co.uk`** — everything operational, under a new
  **Logistics** tab.

**Moving to ops / Logistics:** manufacturing overview, stock, tag printer,
purchase orders, BOMs, items, item-categories, designs, DTF nesting.

**Still to find a home for:** frame capture, social, meetings / people / team.
(Frame capture and social are content-adjacent, so they may stay in admin;
meetings / people / team are team-operational and look like they belong in ops.)

**Not yet started.** Notes for whoever picks this up:

- Most of these pages read ERPNext (items, BOMs, purchase orders, stock) and ops
  already has working ERPNext credentials, so the data side is largely a move
  rather than a rewrite.
- The pages also depend on this repo's `lib/dataCache` JSON-blob tables
  (`designs`, `nesting_sheets`, `meetings`, `people`, `social_posts`, `items`,
  `item_categories`, `stock_snapshot`, …) and on the uploads volume behind
  `/api/r2` + `/api/uploads`. ops currently has its own database (`ops`) and its
  own auth, so decide deliberately: share this repo's tables and upload volume,
  or migrate the data into ops. Sharing avoids two copies of design artwork and
  keeps the nesting/design relationship intact.
- `frames`/`social` upload media into the same volume and serve it from the
  public site, so any move has to keep those URLs working or redirect them.
- Do it page by page, behind the existing sidebar entries, rather than in one
  cut — the sidebar in `components/admin/AdminLayoutClient.tsx` and the finance
  shell's remapping are the places that decide where a page appears.

## Deferred decisions

1. **CMYK.** DTF.UK's artwork requirements ask for CMYK; our export is sRGB.
   PNG cannot carry CMYK at all, so compliance would mean generating a PDF and
   converting it server-side with Ghostscript. **Decided (Sep 2026):** stay
   sRGB for now — every source design is RGB and DTF.UK's RIP will convert.
   Revisit if they reject a file.

2. **SVG export and Affinity.** The SVG export embeds each design once in
   `<defs>` and references it per placement with `<use>`, which keeps files to
   tens of MB. Embedding a full copy per placement (the earlier approach) is
   Affinity-safe but crashed the browser past ~2 large designs (a 24 MB raster
   × 14 placements exceeded the string limit). Affinity's importer has
   historically dropped `<use>` instances, so if an Affinity-editable export is
   ever needed, build the PDF instead of reverting.

3. **PNG export builds the file in memory.** Fine to ~15 m (the longest sheet
   used so far) and roughly 25–30 m before a tab strains. If longer sheets are
   ever needed, stream to disk with the File System Access API instead — the
   band rendering already keeps canvas memory constant.

4. **No guard on DTF.UK's 100 m sheet limit.** Nothing warns if a sheet grows
   past it. Low priority: longest sheet so far is 15 m.

5. **Staple Tee source resolution.** The artwork is 3543 × 4724 px = 273 DPI at
   33 × 44 cm. The export declares 300 DPI but cannot add detail, so these
   print slightly softer than the file suggests. Fix at source:
   `~/Library/Mobile Documents/com~apple~CloudDocs/…/2025-09-22 Staple Tee/Product Designs/Artwork Sizing.afdesign`.

6. **Sheet locking is only in the sheets list** now that the Sheet panel's
   buttons were removed. Consider auto-locking a sheet when it's ordered, so a
   quote can't drift while the design is still being tweaked.

## Landmines

- **`nginx.conf` on the server is uncommitted.** `/root/thebreaksurf-site/nginx.conf`
   carries ~155 lines of local changes (edge routing for ops/mail/finance)
  that exist only on the VPS. A `git pull` that resets the working tree, or a
  rebuild from a fresh checkout, loses them. Commit it.
- **This repo's `AGENTS.md` contradicts the code.** It says "public-facing only,
  no admin code", but the repo ships the admin service (`app/admin/**`) as well.
  A future agent following it may refuse to touch code that lives here.
- **`deploy.sh` runs `git pull`.** Server-side edits to tracked files block the
  pull or get clobbered; make changes in git, not on the box.
- **MariaDB, not SQLite/D1.** `datetime('now')`, `COLLATE NOCASE` and similar
  SQLite-isms fail at runtime (they were removed repo-wide in Sep 2026 — don't
  reintroduce them).
- **ffmpeg filtergraph quoting.** A bare comma inside `scale=min(w,iw)` splits
  the filtergraph ("No such filter"). Escape it as `min(320\,iw)`, and note
  there is no shell when args are passed as an array.
- **Neither ffmpeg nor Ghostscript decodes SVG.** Design thumbnails therefore
  only exist for raster artwork; SVGs fall back to the original file.
- **Ghostscript owns EPS/AI/PDF conversion** (`lib/vectorRaster.ts`): rasterise,
  trim blank margins from the alpha, then store. Margins are trimmed for
  transparent rasters too — but never for opaque formats, where a "background"
  can't be told apart from artwork.
- **The missing-table trap.** `designs`, `nesting_sheets`, `meetings`, `people`
  and `social_posts` were absent from the MariaDB migration until Sep 2026
  (`006_missing_admin_tables.sql`). Routes reading them returned 500 and the
  pages swallowed it into an empty list, so check the table exists before
  debugging a "page shows nothing" report.

## Landed

- **DTF nesting**: rotation (three heuristics, best result kept, never longer
  than no-rotation), cutting margin between prints, theme-aware checkerboard
  preview with a sheet outline, PNG export at 300 DPI streamed in bands (one
  file per sheet, 6 s / ~200 MB for a 5 m sheet), per-design cost allocation
  that reconciles to the order total in whole pence, additional costs shared by
  area, Save-vs-Order header button.
- **Designs**: EPS/AI/PDF upload with Ghostscript rasterisation at the print
  size, automatic trimming of blank artboard margins, WebP thumbnails on cards,
  print sizes on cards in mm/cm/m, unit selector in the add-design dialog,
  card-stack count badge.
- **Pi-era designs migrated** (6 designs, 1 nesting sheet) with artwork copied
  from the Pi and checksummed both ends.
- **Vault SSO on the admin panel** (Dec 2026): `admin.thebreaksurf.co.uk` signs
  in through Vault OIDC only (`VAULT_REQUIRE_VAULT=true`, client `Admin` =
  `vault_63c2b6a0638edb5ebf513929`, redirect
  `https://admin.thebreaksurf.co.uk/api/auth/vault/callback`). Logic in
  `lib/vaultAuth.ts`; `proxy.ts` sends unauthenticated `/admin*` to Vault and
  forwards `/admin*` on the shop host to the admin host (the OIDC cookies are
  host-only, so the handshake must not start on the shop host). Password, TOTP,
  passkey and setup routes return 403 `vaultRequired`. A Vault identity maps by
  verified email onto an existing `users` row — never auto-created — so Archie
  needs a Vault account before he can sign in. Revert with
  `VAULT_REQUIRE_VAULT=false` and recreate `web` + `admin`.
- **Email moved from Resend to Nightmail** (Dec 2026): `lib/nightmail.ts` is a
  plain REST client (`POST /v1/emails/send`, Idempotency-Key support), and
  `lib/resend.ts` became `lib/email.ts` keeping every template plus
  `FROM_EMAIL`/`REPLY_TO`. All six senders (order confirmation, dispatch,
  review request, daily health, welcome code, pickup ready) and the inline
  sends in the Stripe webhook, university ready/drop-off routes now go through
  Nightmail. Order and dispatch sends carry deterministic idempotency keys
  (`order-confirmation:<session>`, `dispatch:<order>`) so a retry cannot
  double-send. The Resend audience mirror in subscribe/unsubscribe is gone
  (the subscribers table is ground truth) and the `resend` dependency is
  removed. The site uses its own Nightmail key ("The Break Surf site",
  `nm_9e92ff6e`, read+send, limited to `thebreaksurf.co.uk`) rather than
  SnailMail's.
- **Order status updates fixed and made deliberate** (Dec 2026): the PATCH
  handler spread the saved record after the new status, so every update after
  the first returned 200 but stored nothing. Now the record spreads first and
  `status`/`trackingNumber` win. The orders page confirms before changing
  status: "On its way" (renamed from Sent) opens a dialog for the InPost
  tracking number with a "Send on its way email" button, and "Delivered" asks
  "Has this order arrived with the customer?" (no email). The dialog also says
  when the on-its-way email was already sent (from `sentAt`), so confirming
  again only updates tracking. Both order emails and the new-order alert now
  share one reference format (`shortRef`, `TBS-XXXXXXXX`), and the tracking
  button links to `inpost.co.uk/tracking/result?trackingNumber=…` for the
  order's actual number.

## Elsewhere (other systems, tracked here so they don't get forgotten)

- **ops-dashboard**: homepage ported into the app (was a static prototype),
  department board with ERPNext-driven finance tasks, AI briefing via a
  Settings key, Network CRM. The "Email — Needs Reply" card is a placeholder
  until SnailMail exposes a readable feed.
- **companies-finance**: receipts pipeline fixed (inbound attachment download,
  webhook signing secret, an always-true duplicate check, SQLite-ism clean-up).
  The **month import plan is built**: statements are recorded per account per
  month (`statement_imports`), accounts carry an opening/closing month
  (`bank_account_settings`), the **Import** button next to Rules shows the
  oldest incomplete month with a feed list and uploads, and the transactions
  table is capped at the last complete month. History through July 2026 was
  bootstrapped by hand (operator's assertion).

  **The Accounts view is built** — Rules | Import | Accounts in the header, each
  its own modal. Accounts carry a kind (current / merchant-clearing), their
  ledger account, their payout destination and their service window, all
  editable in one table; creating one makes the real ERPNext ledger Account and
  Bank Account. The two maps that used to be hardcoded (balances'
  `app/api/admin/bank-transactions/balances/route.ts`, payout routing in
  `lib/payoutTransfer.ts`) now read per-account settings with the old maps as
  fallbacks.

  **Deploy note:** the finance rsync must keep `--delete`. A stale deleted route
  on the server (`closed-from`) imported exports that no longer existed and
  failed the Docker build, while the container happily kept serving the old
  image — the deploy looked fine and nothing had changed.
- **SnailMail**: mail to `receipts@` is diverted into its own mailbox; the
  receipts alerting and any needs-reply feed still depend on a finance-side or
  worker-side endpoint.

## Email sending moved to Ops (Dec 2026)

Shop transactional emails no longer send from this repo. The Stripe
webhook here (`app/api/webhooks/stripe`, endpoint
`we_1Trb4N9Jx6KL1oDwzu7AOpcE`) is DISCOUNTS ONLY and must never send
order emails again. Order confirmations, new-order alerts, dispatch,
review requests and the daily health report all fire from the Operations
dashboard (`app/api/webhooks/stripe` + `/api/cron/*` in the operations
repo, endpoint `we_1UpSiZ9Jx6KL1oDwMWccXZsI`) through Nightmail. The
Finance app's Resend sending was retired the same day. The shop
`pending_checkouts` row is the Ops webhook's processed-marker — Ops
deletes it after both emails succeed. Watchdog scripts
(`infra/cache-watchdog.sh`, `infra/connectivity-watchdog.sh`) now alert
via Nightmail but still need installing on the Pi.
