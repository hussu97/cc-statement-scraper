# Production — Bank Ledger (v2)

This is the free-tier deployment plan and operations guide for Bank Ledger (v2), with a record of the
cutover from legacy v1 (§10). Read [ARCHITECTURE.md](ARCHITECTURE.md) first.

> **Production data is irreplaceable.** Never push migrations, deploy functions or run writes
> against the production project without an explicit go-ahead (CLAUDE.md §11). The `legacy`
> schema is the historical record of v1: never write to it.

---

## 1. Services

| Service | Platform (free tier) | Identifier |
|---|---|---|
| Database, Auth, Storage, Edge Functions, Realtime, Vault, pg_cron, pgmq | Supabase Free | project **`cc-statement-scraper`**, ref **`<project-ref>`** (also holds the read-only `legacy` schema) |
| Statement parser | GCP Cloud Run | GCP project `<gcp-project>`, service `ccs-parser`, region `me-central1` (Doha), min instances 0 |
| Web app | Vercel Hobby | root directory `apps/web` |
| iPhone app | TestFlight | bundle `com.example.ledger`, team `<apple-team-id>` (placeholders: the real values live only in the gitignored `apps/ios/Config/Identity.xcconfig`, §7) |
| Gmail push | GCP Pub/Sub | topic `ccs-gmail-push`, push subscription → `gmail-push` function |
| Outlook | Azure app registration (personal accounts) | polled by `outlook-poll` |
| Error tracking | Sentry (free) | projects `credit-card-ledger-backend`, `credit-card-ledger-apps` |
| LLM | Anthropic API | `ANTHROPIC_API_KEY` (optional; costs a few cents a month) |
| Scraper | Local laptop | `scraper/` CLI |

**Free-tier limits to watch:**
- 500 MB database and 1 GB Storage. The PDFs are the bulk.
- 500k Edge Function invocations a month. The worker kick only calls the worker when a queue
  has work.
- The project pauses after 7 idle days. Daily SMS and cron traffic keep it awake, and
  `ops-heartbeat` alerts if it pauses.

**Tooling:**
- Supabase CLI ≥ 2.100, `gcloud`, Node 20 + pnpm, Deno 2, Python 3.12 + uv, Xcode + XcodeGen.
- `psql` (or the Supabase SQL editor) for Vault and one-off SQL.

```bash
supabase login
supabase link --project-ref <project-ref>     # asks for the DB password
```

---

## 2. Supabase

### 2.1 Postgres version (upgrade recommended)

The project runs **Postgres 17.6.1.104**. On this build, calling a function the caller lacks
EXECUTE on **segfaults the server**. v2 never uses `REVOKE EXECUTE` and guards every RPC in its
body instead, so it is safe as is. Still, a crash-on-call bug in production Postgres is worth
leaving behind:

1. Dashboard → Project Settings → Infrastructure → **Upgrade** to the latest offered 17.x
   image. Do it during the cutover freeze (§10, step 3), after the backup: it restarts the
   database (a few minutes of downtime).
2. After the upgrade, re-run the repro on a scratch function (create, revoke from
   `authenticated`, call as `authenticated`). Expect `permission denied`, not a crash. Record
   the result in CLAUDE.md §1.6. Keep the in-body guards either way.

### 2.2 Auth

Dashboard → Authentication:
- **URL Configuration.** Site URL is the Vercel production URL (the invite email's *Open Bank
  Ledger* button points there). There are no sign-in links, so no extra redirect URLs are needed.
- **Sign-in is code-only.** Providers → Email enabled; every email template carries a one-time
  code (`{{ .Token }}`, 8 digits in production) and **no sign-in link**. No one has a password
  except the App Review demo account (§7, step 5), which the iOS app's *Sign in with a password*
  exists for; an account without a password can't sign in that way.
  The templates live in `supabase/templates/*.html` and `[auth.email.template.*]` in
  `supabase/config.toml`, and were pushed to production on 2026-10-08 (§2.7).
- **Passkeys** (Authentication → Passkeys, beta): enabled. Relying party: display name
  `Bank Ledger`, **RP ID `<web-host>`**, origin
  `https://<web-host>`. The iOS app uses the same RP through its Associated
  Domains entitlement `webcredentials:<web-host>`, which Apple verifies
  against `https://<web-host>/.well-known/apple-app-site-association`
  (`apps/web/public/.well-known/`, team `<apple-team-id>`, served as JSON by `vercel.json`).
  **Changing the RP ID (e.g. a custom domain) strands every existing passkey**; people would
  sign in with a code and add a new one. Clients: supabase-js ≥ 2.105, supabase-swift ≥ 2.48
  (`@_spi(Experimental)`). After an email-code sign-in both apps offer to add a passkey; "Not
  now" is remembered per user on that device, and Settings → Account (web) / Settings →
  Passkeys (iOS) add, rename and remove them.
- **Sign-ups: off, always.** Authentication → Sign In / Providers → *Allow new users to sign
  up* = **off** (local `supabase/config.toml` has `[auth] enable_signup = false` to match). A
  signed-up stranger could create ledgers and use storage, LLM and queue capacity, so Bank Ledger
  never accepts self-registration. The email-code request never creates users
  (`shouldCreateUser: false` on web and iOS); an unknown email is told to ask a ledger owner for an invite.
- **Adding a member** (sign-ups stay off):
  1. An owner adds the email. The Edge Function **`member-invite`** (`{profile_code, email,
     role}`) runs `add_profile_member` as the owner and, when the email has no confirmed Auth
     user (`invited`), sends the Auth invite email itself (`auth.admin.inviteUserByEmail`;
     invites work with sign-ups disabled). `{"action": "resend"}` re-sends it to a pending
     member; neither sends to an address invited in the last 10 min. The web Settings → Members
     "Invite" and "Resend invite" buttons call it.
  2. Fallback: Dashboard → Authentication → Users → **Invite user** with that email.
  3. The invite email tells them to open Bank Ledger and sign in with that address; the code
     they request confirms the account (the *Confirm signup* template also sends a code). The
     pending invite attaches only then, once the address is **confirmed** (DB-23), so the
     member shows as pending until their first sign-in.

  If the email already has a confirmed account, step 1 adds them directly (`added`) and nothing
  is sent. The invite's redirect is the caller's own web origin (`ALLOWED_ORIGINS` when set; it
  must be in the Auth redirect allow-list), or the Site URL without an Origin (iOS); the
  code-only templates don't link to it. Invites count against Auth's email rate limit (SMTP
  below).
- **SMTP.** The built-in sender is heavily rate-limited (a few emails an hour). That is fine for
  two people. Configure custom SMTP if OTP emails go missing.

### 2.3 Database migrations

```bash
supabase db push --dry-run          # lists the migrations that would run
supabase db push                    # applies supabase/migrations/* in order
```

- The first migration, `20261008000000_quarantine_legacy.sql`, **moves every legacy table and
  enum from `public` into a `legacy` schema**, only when `public.alembic_version` exists. It ran at the cutover (§10
  step 4) and is a no-op on a fresh database.
- The migrations also:
  - enable the extensions `pg_trgm`, `pgmq`, `pg_cron` and `pg_net`
  - create the private Storage bucket **`statements`** (25 MB, `application/pdf`)
  - create the pgmq queues (`parse_document`, `llm_categorize`, `sms_fallback` and
    `storage_cleanup` for PDFs of a deleted profile, each with a `_dlq`)
  - schedule the pg_cron jobs (§2.6)
  - add the Realtime publication
- `supabase/seed.sql` is **local only**. `db push` never runs it.
- **`public.rls_auto_enable()` (X-10, decided: leave it).** Production carries Supabase's
  `rls_auto_enable()` helper (and possibly its `ensure_rls` event trigger), which the local stack
  and CI don't have. It only turns RLS on for new tables, which every v2 migration does anyway,
  so it is harmless. Leave it; don't quarantine or drop it. Drift checks should ignore it.
- **Migrations are never squashed (DB-41, decided).** All `20261008*` migrations are in
  production, so they stay as they are, including the stale `…900_legacy_import.sql` file name
  in the comment at the top of `20261008000000_quarantine_legacy.sql` (the file is
  `20261008000950_legacy_import.sql`). The final definition of a redefined function is listed in
  docs/audit/01-database.md, Appendix A.
- **`20261010000410_document_events_retention.sql` is flagged destructive.** Its
  `private.purge_document_events()` body contains a `DELETE FROM public.document_events` (90-day
  retention), which the deploy gate's grep reports. Nothing is deleted when the migration runs;
  rows are purged later by `ledger-nightly`. A push-triggered deploy stops on it: run the
  **Deploy Supabase** workflow by hand with `allow_destructive` (after a yes in chat, §9).
- **Tests that pin "today".** `ingest_parsed_document` rejects statements dated more than 31
  days ahead. pgTAP suites with fixed future dates set `ledger.test_today`; nothing in
  production sets it.

The **Deploy Supabase** workflow (§9) does the same from GitHub.

### 2.4 Vault secrets

Two Vault secrets drive every pg_cron → Edge call: `project_url` and `edge_cron_secret`.
`edge_cron_secret` **must be the same value** as the `CRON_SECRET` function secret (§2.5), so
both come from one place: the `CRON_SECRET=` line of the gitignored
`supabase/functions/.env.production`. Generate it once, never inline:

```bash
# Only if the file has no CRON_SECRET yet (it does today; never regenerate during the cutover):
#   printf 'CRON_SECRET=%s\n' "$(openssl rand -hex 32)" >> supabase/functions/.env.production
export CRON_SECRET="$(grep '^CRON_SECRET=' supabase/functions/.env.production | cut -d= -f2-)"

psql "$LEDGER_DB_URL" -X -q \
  -v project_url=https://<project-ref>.supabase.co \
  -v edge_cron_secret="$CRON_SECRET" \
  -f scripts/cutover/set-vault-secrets.sql
```

- The template ([scripts/cutover/set-vault-secrets.sql](scripts/cutover/set-vault-secrets.sql))
  holds no values. It refuses empty, placeholder (`<…>`) or short secrets and uses
  `private.vault_upsert`, so re-running it updates instead of failing.
- Never run it with `psql -a`/`-e`: they echo the interpolated secret.
- Setting `edge_cron_secret` switches the cron calls on. Do it only after the functions are
  deployed and their secrets are pushed (§10 step 6).
- To check Vault matches the function secret without printing either, compare
  `select encode(extensions.digest(decrypted_secret, 'sha256'), 'hex') from vault.decrypted_secrets where name = 'edge_cron_secret';`
  with `printf %s "$CRON_SECRET" | shasum -a 256`.

Per-profile and per-mailbox secrets are written through RPCs, never by hand:

| Vault name | Written by | Read by |
|---|---|---|
| `profile:<prf_…>:FAB_PDF_PASSWORD` … `MASHREQ_PDF_PASSWORD`, `ADCB_CID` | web Settings → PDF passwords (`set_profile_secret`) | worker → parser `settings` |
| `mailbox:<mbx_…>:refresh_token` | web Settings → Sources → mailbox → Set refresh token (`set_mailbox_secret`) | gmail-push, gmail-watch-renew, outlook-poll |

### 2.5 Edge Functions

Function secrets (`SUPABASE_URL` and the API keys — `SUPABASE_SECRET_KEYS` /
`SUPABASE_PUBLISHABLE_KEYS`, plus the legacy `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY` —
are injected automatically; see §2.8) have **one source of truth**: the gitignored
`supabase/functions/.env.production`. Complete it, then push it with
[`scripts/cutover/set-edge-secrets.sh`](scripts/cutover/set-edge-secrets.sh). Never type
secrets inline and never push a file that still holds placeholders. The committed
`supabase/functions/.env.example` lists every key name the functions read (required,
production-only, local-only, optional; no values), and a `deno test` guard fails when code
reads a key it doesn't list.

| Key | Where the value comes from | In the file today |
|---|---|---|
| `CRON_SECRET` | generated once (`openssl rand -hex 32`); the same value goes to Vault `edge_cron_secret` (§2.4) | yes |
| `PARSER_SECRET` | the Secret Manager `parser-secret` value (identical to `services/parser/.env.production`) | yes |
| `PARSER_URL` | the URL printed by the parser deploy (§3), **only after it has deployed** | placeholder |
| `ANTHROPIC_API_KEY`, `LLM_MODEL` | Anthropic console | yes |
| `TERMSHEET_LLM_MODEL` | optional: the model that reads term sheets (default `claude-sonnet-5-5`) | no (default) |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Sentry `credit-card-ledger-backend` DSN; `production` | yes |
| `SENTRY_RELEASE` | the commit being deployed: pass `--sentry-release "$(git rev-parse --short HEAD)"` (the Deploy Supabase workflow also sets it) | placeholder |
| `GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET` | the Google OAuth client `ledger-gmail` in `<gcp-project>` (§5) | set (2026-10-12; secret broken by a glued line 2026-10-21, see below) |
| `MS_OAUTH_CLIENT_ID`, `MS_OAUTH_CLIENT_SECRET` | the Azure app registration (§6); moved from the legacy DB at cutover. The secret expires: rotate it per §6.5 | set (secret failed 2026-10-14) |
| `GMAIL_PUSH_AUDIENCE` | `https://<project-ref>.supabase.co/functions/v1/gmail-push` | set |
| `GMAIL_PUSH_SA_EMAIL`, `GMAIL_PUBSUB_TOPIC` | §5: `gmail-push-invoker@<gcp-project>.iam.gserviceaccount.com`, `projects/<gcp-project>/topics/gmail-statements` | set |
| `ALLOWED_ORIGINS` | the Vercel production URL(s), comma-separated. The **first** is also the MCP server's OAuth issuer and must equal the issuer in `https://<web-host>/.well-known/oauth-authorization-server` ([docs/mcp.md](docs/mcp.md)) | set |

```bash
# 1. Fill in the missing lines with an editor (not `echo`, which lands in shell history).
# 2. Check without pushing — prints key names only, refuses empty/<placeholder> values and a
#    value with another KEY= glued on (a line added without a newline before it: on
#    2026-10-21 GMAIL_OAUTH_CLIENT_SECRET went out as <secret>GMAIL_SENTRY_ALERTS=on and every
#    Gmail refresh failed invalid_client):
scripts/cutover/set-edge-secrets.sh --dry-run --sentry-release "$(git rev-parse --short HEAD)"
# 3. Push (asks you to type the project ref):
scripts/cutover/set-edge-secrets.sh --sentry-release "$(git rev-parse --short HEAD)"
supabase secrets list --project-ref <project-ref>      # names and digests only
```

- The script pushes exactly the keys in the file, through a private temp copy, and never
  prints values. Keys absent from the file are left unchanged in production, so you can push
  early (without the OAuth keys) and push again after step 7. Every push is the complete,
  validated file, so a later push can never reset a good value to a placeholder.
- It refuses to run if `CRON_SECRET`, `PARSER_URL` or `PARSER_SECRET` is missing, if
  `PARSER_URL` isn't `https://` or points at a local host, or if the file contains
  `PARSER_DOCUMENT_BASE_URL` or `LEDGER_E2E` (local only).
- Optional overrides: `MS_OAUTH_TENANT` (`consumers`), `OUTLOOK_LOOKBACK_DAYS`,
  `GMAIL_SENTRY_ALERTS` (unset = Gmail errors and Gmail mailbox/watch health stay out of Sentry; `on` in production since 2026-10-12),
  `OUTLOOK_BUDGET_MS`, `GMAIL_PUSH_BUDGET_MS`, `WORKER_BUDGET_MS`, `PARSER_TIMEOUT_MS`, `EDGE_WALL_CLOCK_MS`,
  `OPS_SMS_UNPARSED_THRESHOLD`, `OPS_OPEN_REVIEWS_THRESHOLD`, `OPS_QUEUED_DOCUMENT_AGE_S` and `SENTRY_TRACES_SAMPLE_RATE`
  (see README). Add them to the same file.
- **`RL360_LOGINS`** (rl360-sync): a one-line JSON array
  `[{"profile_code":"prf_…","username":"…","password":"…"}]`, one entry per ledger whose
  owner has an RL360 Online Service Centre login. The owner types it into
  `supabase/functions/.env.production` themselves (never in chat, git or a terminal command);
  push it with the script above. Unset, the sync does nothing. After the first push, run the job
  once (`curl … /functions/v1/rl360-sync -H "x-cron-secret: $CRON_SECRET" -d '{"sync":true}'`): it
  claims each profile's RL360 plan and backfills month-end values 30 at a time (the daily runs
  finish the rest). A refused sign-in or a changed page layout reaches Sentry; messages never
  carry the login or page text.
- **`SWISSQUOTE_LOGINS`** (swissquote-sync): a one-line JSON array
  `[{"profile_code":"prf_…","username":"…","password":"…","card":{"a1":"…",…,"j10":"…"},"currency":"USD"}]`.
  `card` is the Level-3 matrix card (cell → code); together with the password it is the whole
  sign-in. Write it with `uv run --with pdfplumber scripts/cutover/swissquote-logins.py --card
  <card PDF> --profile prf_… --credentials-env <file with SWISSQUOTE_USERNAME/PASSWORD>` (it
  writes into `.env.production` and prints only a count), then push with the script above. Unset,
  the sync does nothing. After the first push, run it once with `-d '{"sync":true,"terms":5}'`:
  it builds the history and reads 5 term sheets (the nightly runs read one each). Each run signs
  out any open Swissquote web session.
- **`ZERODHA_LOGINS`** (zerodha-sync): a one-line JSON array
  `[{"profile_code":"prf_…","user_id":"…","password":"…","totp_secret":"…","api_key":"…","api_secret":"…"}]`.
  It holds the Kite login, the base32 seed of its TOTP and the user's own Kite Connect Personal
  app (free). Together they are full access to the Zerodha account: keep them only in
  `.env.production`. Before the first run:
  1. In the Kite developer console, set the app's redirect URL to any URL (the sync reads the
     token from the redirect and never opens it).
  2. Authorise the app once, by signing in through
     `https://kite.trade/connect/login?v=3&api_key=<key>` in a browser.

  Write the secret with `python3 scripts/cutover/zerodha-logins.py --profile prf_…`. It asks
  without echo, writes into `.env.production` and prints only a count. Push it with the script
  above. Unset, the sync does nothing. After the first push, run it once with
  `-d '{"sync":true}'`. The history starts with that run: the free plan has no market data to
  backfill.
- **Worker timing.** Leave `PARSER_TIMEOUT_MS` at its default **75000** (set it explicitly only
  to document it): it must stay above the parser's own 60 s kill (§3) and below Cloud Run's
  120 s request timeout. `EDGE_WALL_CLOCK_MS` is 150000 on the free plan (400000 on paid); the
  worker starts a parse round only if `PARSER_TIMEOUT_MS` + 20 s still fits before it.
- **`SENTRY_ENVIRONMENT` must be `production`.** Unset, `local`, `development` and `test`
  disable Sentry even with a DSN (§8).
- **Never set `PARSER_DOCUMENT_BASE_URL` in production.** It exists for local Docker only.

Deploy every function. Each one's `verify_jwt = false` comes from `supabase/config.toml`:

```bash
supabase functions deploy --project-ref <project-ref>
# statements-upload sms-ingest worker gmail-push gmail-watch-renew outlook-poll ops-monitor fx-rates metal-prices stock-prices termsheet-extract rl360-sync swissquote-sync zerodha-sync member-invite mcp
```

Smoke test (`CRON_SECRET` exported from the same file as in §2.4):

```bash
export CRON_SECRET="$(grep '^CRON_SECRET=' supabase/functions/.env.production | cut -d= -f2-)"
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<project-ref>.supabase.co/functions/v1/worker   # 401 without x-cron-secret
curl -s -X POST https://<project-ref>.supabase.co/functions/v1/worker \
  -H "x-cron-secret: $CRON_SECRET" -d '{"sync":true}'                                                         # summary JSON
```

### 2.6 pg_cron jobs (created by migrations)

| Job | Schedule (UTC) | Runs |
|---|---|---|
| `ledger-worker-kick` | every minute | `worker`, only when a queue has visible messages |
| `ledger-recategorize-sweep` | `17 */3 * * *` | stale `rules_version` sweep |
| `ledger-fx-rates` | `0 21 * * *` | `fx-rates` function |
| `ledger-metal-prices` | `7 */6 * * *` | `metal-prices` function (gold/silver prices; no secret beyond `CRON_SECRET`) |
| `ledger-stock-prices` | `30 22 * * 1-6` | `stock-prices` function (closes of the shares structured notes follow and of hand-entered shares with a symbol, from Yahoo Finance, no key; then settles the notes) |
| `ledger-rl360-sync` | `20 2 * * *` (06:20 Dubai) | `rl360-sync` function (RL360 plan values and premiums; needs `RL360_LOGINS`, skips when unset) |
| `ledger-swissquote-sync` | `30 21 * * *` (01:30 Dubai) | `swissquote-sync` function (the Swissquote cash account, positions, values and note terms; needs `SWISSQUOTE_LOGINS`, skips when unset) |
| `ledger-zerodha-sync` | `0 18 * * 1-5` (23:30 IST, 22:00 Dubai) | `zerodha-sync` function (Kite and Coin holdings, Funds cash and the day's value; needs `ZERODHA_LOGINS`, skips when unset) |
| `ledger-nightly` | `0 22 * * *` (02:00 Dubai) | purge `document_events` older than 90 days, void released authorisations, recurring detection, insights, net worth snapshot |
| `ledger-llm-enqueue` | `0 18 * * *` | queue uncategorised merchants for the LLM |
| `ledger-legacy-choices` | `45 22 * * *` | apply staged legacy category choices once per transaction (cutover helper); unschedules itself when nothing is pending or 30 days after staging |
| `ledger-ops-monitor` | `*/15 * * * *` | `ops-monitor` → Sentry plus the `ops-heartbeat` check-in |
| `ledger-gmail-watch-renew` | `0 3 * * *` | `gmail-watch-renew` |
| `ledger-outlook-poll` | `5 * * * *` | `outlook-poll` |
| `ledger-mcp-cleanup` | `37 23 * * *` | `private.mcp_cleanup()`: spent sign-in codes, old AI app call records, apps that never connected |
| `ledger-cron-history-purge` | `50 23 * * *` | delete `cron.job_run_details` older than 7 days |

Check job health with `select jobname, schedule, active from cron.job;` and
`select * from cron.job_run_details order by start_time desc limit 20;`.
`ledger-legacy-choices` removes itself (above); `select * from private.legacy_unmatched_choices();`
lists staged choices that never met a v2 line, and
`select * from private.legacy_unresolved_category_names();` lists legacy category names that
match no v2 category even after `private.legacy_category_aliases` (`Entretainment` →
`Entertainment` is built in; add a row there for any other typo, then the cron applies it).
Legacy fingerprints collide for genuine same-day repeat purchases, so a fingerprint-keyed choice
can land on both lines of such a pair (DP-21, accepted: v2 keeps every row).

**Run-history growth.** pg_cron logs every run in `cron.job_run_details` (about 1.6k rows a day;
the every-minute worker kick alone is 1,440). `ledger-cron-history-purge` (migration
`20261008001800`) keeps 7 days, which is enough for `ops_health`'s `cron_last_success` to see
each daily job.

### 2.7 Dashboard settings to change at cutover

`db push` doesn't manage these. Tick them off in the §10 step listed.

| Setting | Where | Value | When |
|---|---|---|---|
| Postgres version | Project Settings → Infrastructure → Upgrade | latest 17.x (off **17.6.1.104**, which segfaults when a caller lacks EXECUTE, §2.1) | step 3, after the backup |
| API max rows | Project Settings → Data API → *Max rows* | **2000** (set 2026-10-08 via `[remotes.production.api]`) (the web's largest page size; the default 1000 silently truncates 2000/page). Local `supabase/config.toml` `[api] max_rows` must match | step 4 |
| New user sign-ups | Authentication → Sign In / Providers → *Allow new users to sign up* | **off** (members are invited, §2.2) | before the day (no later than step 4) |
| Site URL and redirect URLs | Authentication → URL Configuration | the Vercel production URL (§2.2) | step 9 |
| Legacy API keys | Project Settings → API Keys → *Legacy API keys* | **disabled**, only after the §2.8 checklist passes | after cutover (§2.8) |

**Auth config as code.** `supabase/config.toml` holds the Auth email templates
(`supabase/templates/`: *Magic Link*, *Confirm signup*, *Invite user*, *Change Email Address*,
*Reauthentication*; code only, no links). Every setting that differs between local and
production is pinned in the `[remotes.production]` block at the end of the file, so
`supabase config push --project-ref <project-ref>` (from the repo root) can only write
production's own values plus the shared templates.

> **Warning.** `supabase config push` has no dry run, sends the whole file, and does **not**
> ask for confirmation when stdin isn't a terminal. Never run it to "preview a diff"; it is a
> production write (CLAUDE.md §11). When a setting changes in production, update
> `[remotes.production]` in the same commit. Verify afterwards with
> `curl -s https://<project-ref>.supabase.co/auth/v1/settings -H "apikey: <publishable>"`
> (`mailer_autoconfirm` must be `false`, `disable_signup` `true`, `passkeys_enabled` `true`).
> Passkey/WebAuthn settings aren't managed by CLI 2.109; they stay in the dashboard.

**Product name in dashboards ("Bank Ledger").** Set these once:

| Setting | Where | Value |
|---|---|---|
| Email templates | `supabase/templates/` via config push (above) | Done 2026-10-08 |
| Sender name | Authentication → Emails → SMTP Settings | *Sender name* `Bank Ledger` (needs custom SMTP; the built-in sender's name can't be changed) |
| Google consent screen | GCP `<gcp-project>` → Google Auth Platform → Branding | App name `Bank Ledger` (§5) |
| Microsoft consent | Entra → App registrations → the Outlook app → Branding | Name `Bank Ledger` (§6) |
| App Store Connect | App Information → *Name* | `Bank Ledger` (app id 6820524042); the home-screen name matches |

### 2.8 Supabase API keys (publishable / secret)

The project uses the new API keys; the legacy `anon` / `service_role` JWT keys still work but
nothing in this repo needs them any more (checked 2026-10-08).

| Consumer | Key | Where it is set |
|---|---|---|
| Web | publishable `sb_publishable_…` | `VITE_SUPABASE_PUBLISHABLE_KEY` (Vercel, §4). `src/lib/supabase-key.ts` refuses an `sb_secret_…` value |
| iOS | publishable | `LEDGER_SUPABASE_PUBLISHABLE_KEY` (`Secrets*.xcconfig`, §7) |
| Scraper | publishable (optional `apikey`) | `CCS_SCRAPER_SUPABASE_PUBLISHABLE_KEY` (old `…_ANON_KEY` name = deprecated fallback) |
| Edge Functions | secret (service client), publishable + the caller's JWT (user client) | runtime-injected `SUPABASE_SECRET_KEYS` / `SUPABASE_PUBLISHABLE_KEYS` (JSON, key `default`); fallback custom secrets `SB_SECRET_KEY` / `SB_PUBLISHABLE_KEY` (not set today: not needed), then the legacy env vars |
| pg_cron → Edge | none | `private.invoke_edge` sends only `x-cron-secret` (Vault `edge_cron_secret`), no JWT |
| Admin scripts | secret | `.env.cutover` `SUPABASE_SECRET_KEY`, sent as `apikey` (Supabase rejects secret keys from browsers by User-Agent) |

Notes: user sessions are unaffected (Auth still issues user JWTs; functions verify them with
`auth.getUser`). Realtime authenticates with the signed-in user's JWT, so the 24 h limit on
publishable-key-only connections does not apply. All functions run with `verify_jwt = false`
and authenticate in code (`_shared/auth.ts`), so the new non-JWT keys never hit the gateway check.
Every function logs `supabase: service client using <SOURCE>` on cold start (names only).

**Disabling the legacy JWT keys** (Project Settings → API Keys → *Legacy API keys* →
*Disable JWT-based API keys*; reversible). Verify first, in this order:

1. Edge Functions use the new keys: in the Logs Explorer, every recent
   `service client using …` line says `SUPABASE_SECRET_KEYS` (or `SB_SECRET_KEY`), never
   `SUPABASE_SERVICE_ROLE_KEY`.
2. Clients are switched: the deployed Vercel build has `VITE_SUPABASE_PUBLISHABLE_KEY` and no
   `VITE_SUPABASE_ANON_KEY` (`grep -l eyJhbGci dist/assets/*.js` finds nothing in a local
   `pnpm --filter @ledger/web build` with the prod env); the **TestFlight build installed on every
   tester's phone** was built with `LEDGER_SUPABASE_PUBLISHABLE_KEY` (older builds embed the anon
   JWT and stop working); `scraper/.env` has `CCS_SCRAPER_SUPABASE_PUBLISHABLE_KEY` and no
   `CCS_SCRAPER_SUPABASE_ANON_KEY`.
3. Nothing else sends a legacy JWT: `private.invoke_edge` headers are `Content-Type` +
   `x-cron-secret` only (`select pg_get_functiondef('private.invoke_edge(text,jsonb)'::regprocedure)`),
   there are no Dashboard Database Webhooks, GitHub Actions use only `SUPABASE_ACCESS_TOKEN` /
   `SUPABASE_DB_PASSWORD`, and Gmail Pub/Sub pushes authenticate with Google OIDC (§5).
   Then remove `SUPABASE_SERVICE_ROLE_KEY` from `.env.cutover`.
4. Disable, then smoke-test within minutes: web sign-in + Overview + Activity (Realtime joins),
   iOS sign-in + an SMS Shortcut post, `worker` with `x-cron-secret` → 202,
   `statements-upload` without auth → 401, and one `ccs-scraper upload`. If anything fails,
   re-enable the legacy keys and find the missed client.

---

## 3. Parser on Cloud Run

From `services/parser/README.md`. The parser lives in its own GCP project
`<gcp-project>` (billing linked; Cloud Run, Artifact Registry, Cloud Build and
Secret Manager APIs enabled), Artifact Registry repo `ledger` in `me-central1`
(create once: `gcloud artifacts repositories create ledger --repository-format=docker --location=me-central1 --project=<gcp-project>`).

```bash
PROJECT=<gcp-project>; REGION=me-central1; SERVICE=ccs-parser
envval() { grep "^$1=" "$2" | cut -d= -f2- | tr -d '\n'; }   # piped straight into gcloud, never printed

# One time: secrets in Secret Manager, from the gitignored prod env file (the same
# PARSER_SECRET is in supabase/functions/.env.production), and a least-privilege SA.
# If a secret already exists, use `gcloud secrets versions add <name> --data-file=-` instead.
envval PARSER_SECRET services/parser/.env.production | gcloud secrets create parser-secret     --data-file=- --project "$PROJECT"
envval SENTRY_DSN    services/parser/.env.production | gcloud secrets create parser-sentry-dsn --data-file=- --project "$PROJECT"
gcloud iam service-accounts create ccs-parser --project "$PROJECT"
for s in parser-secret parser-sentry-dsn; do
  gcloud secrets add-iam-policy-binding "$s" --project "$PROJECT" \
    --member "serviceAccount:ccs-parser@$PROJECT.iam.gserviceaccount.com" --role roles/secretmanager.secretAccessor
done

# Build and deploy (from services/parser)
gcloud run deploy "$SERVICE" --source . --project "$PROJECT" --region "$REGION" \
  --service-account "ccs-parser@$PROJECT.iam.gserviceaccount.com" \
  --allow-unauthenticated --min-instances 0 --max-instances 3 \
  --cpu 1 --memory 1Gi --concurrency 4 --timeout 120 \
  --set-secrets PARSER_SECRET=parser-secret:latest,SENTRY_DSN=parser-sentry-dsn:latest \
  --set-env-vars SENTRY_ENVIRONMENT=production,SENTRY_RELEASE=$(git rev-parse --short HEAD),PARSER_ALLOWED_HOSTS=<project-ref>.supabase.co
PARSER_URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)')"
echo "$PARSER_URL"; curl -s "$PARSER_URL/health"      # the URL is not a secret
```

- `--allow-unauthenticated` is required. The worker authenticates with `X-Parser-Secret`, not a
  Google identity token. `PARSER_ALLOWED_HOSTS` limits downloads to the project's Storage.
- **Resource limits are on by default; no env vars needed.** Each parse runs in a killable
  child process: 15 MB / 30 pages / 32 MB inflated streams, 30 s CPU, 60 s wall clock, 768 MB
  address space ([parse-v1 → Resource limits](docs/contracts/parse-v1.md#resource-limits)).
  Breaches are the permanent 422s `PDF_TOO_LARGE` / `PARSE_TIMEOUT`. Override only with the
  `PARSER_*` variables in `services/parser/.env.example`.
- **Timeouts nest:** parser kill 60 s < worker `PARSER_TIMEOUT_MS` 75 s < Cloud Run
  `--timeout 120`. Keep `--timeout 120`.
- `--concurrency 4` with `--memory 1Gi`, measured (SRV-12): a parse peaks at 150-180 MB in its
  child; four concurrent parses of the largest statements peaked at 444 MiB and took 14 s on one
  vCPU (amd64 under emulation), well inside 1 GiB and the 60 s kill. Eight at once would take
  about 52 s, which is why concurrency stays at 4 (each worker run sends at most 3). If parses ever hit
  `PARSE_TIMEOUT` or out-of-memory under load, drop to `--concurrency 2` and raise `--max-instances`.
- After deploying, copy the printed service URL into the `PARSER_URL=` line of
  `supabase/functions/.env.production` (replacing the placeholder) and push it with
  `scripts/cutover/set-edge-secrets.sh` (§2.5). `PARSER_SECRET` there must equal the
  `parser-secret` value; both local prod files already agree.
- The parser runs in **`me-central1`**, in project
  `<gcp-project>`, image repo `ledger`.
- `--source .` uploads `services/parser` to the Cloud Build bucket. `services/parser/.gcloudignore`
  keeps `.env`, `.env.production`, `.venv/`, `tests/` (including `tests/golden/` PDFs) and
  caches out of that upload; `.dockerignore` keeps them out of the image. Check with
  `gcloud meta list-files-for-upload services/parser` (no `.env*` but `.env.example`). The
  Deploy Parser workflow builds from a clean checkout, so it never sees local env files.
- To rotate the secret: add a new secret version, redeploy the parser, then
  `supabase secrets set PARSER_SECRET=…`. Parses fail as *transient* in between and retry.
- The **Deploy Parser** workflow (§9) builds the image with `services/parser/Dockerfile`, pushes
  it to Artifact Registry and runs the same `gcloud run deploy`.

---

## 4. Web on Vercel

| Setting | Value |
|---|---|
| Root Directory | **`apps/web`** (enable "Include files outside the root directory", since it uses workspace packages). |
| Framework preset | Vite |
| Install command | `pnpm install --frozen-lockfile` (Vercel detects pnpm 10 from `packageManager`) |
| Build command | `pnpm build` (`prebuild` builds `@ledger/tokens`, then `tsc -b && vite build`) |
| Output directory | `dist` |
| Node | 20.x or newer |

**Environment variables** (Production; Preview with `VITE_SENTRY_ENVIRONMENT=preview`):

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Dashboard → API Keys → publishable (`sb_publishable_…`; never the secret key) |
| `VITE_SENTRY_DSN` | `credit-card-ledger-apps` DSN |
| `VITE_SENTRY_ENVIRONMENT` | `production` |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` | source-map upload (build only) |
| `SENTRY_PROJECT` | `credit-card-ledger-apps` (also the `vite.config.ts` default) |
| `VITE_TESTFLIGHT_URL` | optional: the Friends & Family public TestFlight link (§7). Shows the TestFlight button in Settings → iPhone SMS; leave unset to hide it |
| `LEDGER_APPLE_APP_IDS` | `<apple-team-id>.<bundle-prefix>` (comma-separated for more apps): the build writes `/.well-known/apple-app-site-association` from it (passkeys' `webcredentials`). **Required**: without it the file is not served and iOS passkeys stop working |
| `LEDGER_WEB_ORIGIN` | optional: this app's production origin, the issuer in `/.well-known/oauth-authorization-server` (AI app connections). Unset, the build uses Vercel's `VERCEL_PROJECT_PRODUCTION_URL` |

The production values are in the gitignored `apps/web/.env.production.local`, which holds
exactly these names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SENTRY_DSN`,
`VITE_SENTRY_ENVIRONMENT`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`. Paste them into
Vercel → Settings → Environment Variables (Production), or `vercel env add <NAME> production`
one at a time. `SENTRY_AUTH_TOKEN` must be a Vercel env var: `vite.config.ts` reads it from
`process.env`, which Vite does not fill from `.env*` files.

**Git integration.** A Git-connected Vercel project builds Production on every push to `main`.
The **legacy** project (rooted at the removed `frontend/`) must stay disconnected from Git until
it is deleted (§10 step 12); a build of `main` would fail.

**Preview deployments: off (decision, audit X-32, 2026-10-09).** A preview build gets the same
env as production (only `VITE_SENTRY_ENVIRONMENT` differs), so it would run unreviewed branch
code against the production Supabase project and its real data, under the production CSP,
and its magic-link redirects aren't in the Auth allow-list anyway. There is no non-production
Supabase project to point previews at, and PR checks don't need them (`ci.yml` → `web` lints,
type-checks, tests and builds every PR). To apply: Vercel → the project → Settings →
Git → **Ignored Build Step** → "Only build production" (or the custom command
`[ "$VERCEL_ENV" != "production" ]`, which skips every non-production build). Revisit only
together with a separate staging Supabase project whose URL the Preview env and CSP use.

**`apps/web/vercel.json`** (picked up from the Root Directory):
- **SPA rewrite.** TanStack Router uses browser history (`/activity`, `/settings`, …), so every
  path except `/assets/*` falls back to `/index.html`. A missing hashed asset stays a 404
  instead of returning HTML.
- **Caching.** `/assets/*` (content-hashed by Vite) is `public, max-age=31536000, immutable`.
  `index.html` keeps Vercel's default revalidation, so a deploy is picked up immediately.
- **Security headers** on every path: `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, a restrictive
  `Permissions-Policy`, and a CSP:
  - `script-src 'self'` plus the sha256 of the inline theme script in `index.html`
  - `connect-src` / `img-src` allow `https://*.supabase.co` (and `wss://` for Realtime) plus
    Sentry ingest (`*.ingest[.us|.de].sentry.io`); the build adds a `<meta>` CSP that pins both
    to the one `VITE_SUPABASE_URL` host (`apps/web/scripts/deploy-config.ts`), and a browser
    enforces both policies, so the effective policy is that host only
  - `font-src 'self'` (Inter and Fraunces are self-hosted via `@fontsource`; no Google Fonts)
  - `worker-src blob:` for the Sentry Replay worker; `frame-src 'self' blob:` for the
    term-sheet PDF viewer (`object-src 'none'`); `frame-ancestors 'none'`
- **No crawling or indexing**: `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet, …`,
  `public/robots.txt` disallows everything, and known crawler user agents are redirected to
  `/robots.txt` (never `/.well-known/`, which Apple's AASA fetcher reads). For more, turn on
  Vercel → Firewall → Bot Protection / AI Bots (dashboard; not in `vercel.json`).
- The file names no production host (the repository is public, CLAUDE.md §14). If the inline
  script in `index.html` changes, update its hash; the vitest guard
  `src/test/vercel-config.test.ts` fails until it matches.

There is no `/api` proxy: the app talks to Supabase directly.

---

## 5. Gmail push

Everything Gmail lives in GCP project **`<gcp-project>`** (account
`<gcp-owner-account>`), which also hosts the parser. The legacy project
`<legacy-gcp-project>` only holds the old OAuth client and an unused topic (see item 8).

**Already provisioned (2026-10-08).** The setup ran these commands; re-run them only to rebuild
it. `PROJECT=<gcp-project>`, `URL=https://<project-ref>.supabase.co/functions/v1/gmail-push`.

1. **APIs:** `pubsub.googleapis.com` and `gmail.googleapis.com` are enabled.
2. **Topic** `gmail-statements` (7-day retention). `gmail-api-push@system.gserviceaccount.com` has
   `roles/pubsub.publisher` on it, so Gmail can publish:
   ```bash
   gcloud pubsub topics create gmail-statements --message-retention-duration=7d --project $PROJECT
   gcloud pubsub topics add-iam-policy-binding gmail-statements --project $PROJECT \
     --member=serviceAccount:gmail-api-push@system.gserviceaccount.com --role=roles/pubsub.publisher
   ```
3. **Push service account** `gmail-push-invoker@<gcp-project>.iam.gserviceaccount.com`
   (= `GMAIL_PUSH_SA_EMAIL`). The Pub/Sub service agent
   `service-<gcp-project-number>@gcp-sa-pubsub.iam.gserviceaccount.com` has
   `roles/iam.serviceAccountTokenCreator` on it, so it can mint the OIDC token.
4. **Push subscription** `gmail-statements-push` → `gmail-push`. The OIDC audience is the function
   URL (= `GMAIL_PUSH_AUDIENCE`). `gmail-push` checks the Google signature, the audience, and
   `email == GMAIL_PUSH_SA_EMAIL`. The ack deadline is 180 s (it must be **≥ 120 s**: a push with
   several PDFs is slow; `gmail-push` answers 503 when its `GMAIL_PUSH_BUDGET_MS` runs out and 500 on a transient failure, both redelivered from the saved cursor, and acks permanent failures with 200 after recording `sync_state.last_error`). Retry backoff is 10 s → 600 s. After 10
   failed deliveries a message goes to the dead-letter topic `gmail-statements-dlq`, which is held
   by pull subscription `gmail-statements-dlq-hold` (7-day retention) for inspection. The Pub/Sub
   service agent has publisher on the DLQ topic and subscriber on the push subscription.
   ```bash
   gcloud pubsub subscriptions create gmail-statements-push --project $PROJECT --topic=gmail-statements \
     --push-endpoint=$URL --push-auth-service-account=gmail-push-invoker@$PROJECT.iam.gserviceaccount.com \
     --push-auth-token-audience=$URL --ack-deadline=180 --message-retention-duration=7d \
     --expiration-period=never --min-retry-delay=10s --max-retry-delay=600s \
     --dead-letter-topic=gmail-statements-dlq --max-delivery-attempts=10
   # Inspect dead letters (does not ack them):
   gcloud pubsub subscriptions pull gmail-statements-dlq-hold --limit=5 --project $PROJECT
   ```
5. **Function secrets** are set (in `supabase/functions/.env.production`, pushed with
   `scripts/cutover/set-edge-secrets.sh`):
   `GMAIL_PUSH_AUDIENCE=$URL`,
   `GMAIL_PUSH_SA_EMAIL=gmail-push-invoker@<gcp-project>.iam.gserviceaccount.com`,
   `GMAIL_PUBSUB_TOPIC=projects/<gcp-project>/topics/gmail-statements`.

6. **OAuth client** `ledger-gmail` in `<gcp-project>` (done 2026-10-12). Gmail
   `users.watch` only accepts a topic in the **same GCP project as the OAuth client**, so the
   legacy client (project `…-488614`) was replaced: its watch on `gmail-statements` failed with
   `GMAIL_400`. Google has no gcloud command for an External consent screen or a Web client, so
   to rebuild it use the console as `<gcp-owner-account>` with `<gcp-project>`
   selected:
   1. **Google Auth Platform → Branding** → *Get started*: app name `Bank Ledger`, support email
      = your Gmail, Audience **External**, contact email → *Create*. Leave the logo, home page
      and privacy policy empty: they start a branding verification that a `vercel.app` home
      page cannot pass (Google wants a domain you own).
   2. **Audience** → stays in *Testing* → *Test users* → add the ingested Gmail address. The app
      is not published: publishing needs a verified home page.
   3. **Data access** → *Add or remove scopes* → *Manually add scopes*:
      `https://www.googleapis.com/auth/gmail.readonly` → *Add to table* → *Update* → *Save*.
   4. **Clients** → *Create client* → **Web application**, name `ledger-gmail`, authorised
      redirect URI `https://developers.google.com/oauthplayground` (v2 has no in-app OAuth code
      exchange: the web app stores a pasted refresh token through `set_mailbox_secret`). Put the
      ID and secret in `supabase/functions/.env.production` as `GMAIL_OAUTH_CLIENT_ID=` /
      `GMAIL_OAUTH_CLIENT_SECRET=` (with an editor) and push them (§2.5). A new client
      invalidates every stored Gmail refresh token: do the next step straight after.
   5. **Mint a refresh token** (also the weekly renewal, below): open
      https://developers.google.com/oauthplayground → ⚙ → tick *Use your own OAuth credentials*
      → paste the client ID/secret → in *Step 1* enter
      `https://www.googleapis.com/auth/gmail.readonly` → *Authorize APIs* → sign in as the
      mailbox → *Advanced* → *Go to Bank Ledger (unsafe)* → *Exchange authorization code for
      tokens* → copy the **refresh token** (leave *Auto-refresh* off; it only affects the
      Playground). Never screenshot or paste the Playground page: it shows the client secret.
   6. **Store it:** web Settings → Sources → the Gmail mailbox → *Set refresh token* → paste →
      save. Then start the watch (item 7) and confirm `renewed: 1`.

   **Weekly renewal.** In *Testing*, Google expires refresh tokens for a restricted scope like
   `gmail.readonly` after **7 days**. When it lapses, `gmail-push` and `gmail-watch-renew` record
   `TOKEN_REFRESH_FAILED:invalid_grant` in the mailbox's `sync_state.last_error` and report it to
   Sentry. Repeat steps 5–6, then run the item 7 curl. Mail that arrives in between is picked up
   by the cursor-reset backfill once the watch is back.
7. **Watch.** `ledger-gmail-watch-renew` renews daily (watches expire after 7 days) on
   `GMAIL_PUBSUB_TOPIC`, using `sync_state.watch_label_ids` (default `["INBOX"]`). Start the
   first watch by hand. `?sync=1` waits and returns `{renewed, failed}`:
   ```bash
   curl -s -X POST "https://<project-ref>.supabase.co/functions/v1/gmail-watch-renew?sync=1" -H "x-cron-secret: $CRON_SECRET"
   ```
   The first push after a watch only stores the history cursor. Later pushes ingest.
8. **Legacy cleanup.** Once the new client is authorised and a watch has renewed, delete these
   from `<legacy-gcp-project>` (as `<legacy-gmail-account>`): the topic
   `gmail-statements` (it has no subscription; Gmail was never live there) and the old OAuth
   client (APIs & Services → Credentials). The old refresh token stops working at that point.

## 6. Outlook

1. Reuse the legacy Azure app registration (personal Microsoft accounts) or create one. Grant
   delegated Graph permissions `Mail.Read` and `offline_access`, and create a client secret
   (note its expiry).
2. Set the function secrets `MS_OAUTH_CLIENT_ID` and `MS_OAUTH_CLIENT_SECRET`, plus
   `MS_OAUTH_TENANT` if not `consumers`.
3. Existing refresh tokens were moved into Vault at cutover. A new mailbox needs an auth-code exchange for a
   refresh token with scope `offline_access https://graph.microsoft.com/Mail.Read`, pasted in
   Settings → Sources.
4. `ledger-outlook-poll` runs hourly at :05. Run it once by hand to verify:
   `curl -X POST …/functions/v1/outlook-poll -H "x-cron-secret: $CRON_SECRET"`.
5. **Client secret rotation.** Azure client secrets expire on a fixed date. When the secret
   expires or is wrong, every Outlook mailbox fails with `TOKEN_REFRESH_FAILED:invalid_client`
   (Sentry: `outlook token refresh failed: HTTP 401 invalid_client AADSTS7000222` for an expired
   secret, `AADSTS7000215` for a wrong value). The refresh tokens in Vault are still good: don't
   reconnect the mailbox. In the Azure portal (App registrations → the app → Certificates &
   secrets), create a new client secret and copy its **Value** (not the Secret ID). Put it in
   `supabase/functions/.env.production` as `MS_OAUTH_CLIENT_SECRET` with an editor, push it with
   `scripts/cutover/set-edge-secrets.sh` (a production action, §2.5), run the item 4 curl, then
   delete the old secret in Azure. Record the new expiry here:
   - current secret expires: _unknown; the previous one stopped working 2026-10-14 between 06:05 and 07:05 UTC_

---

## 7. iOS release (TestFlight)

1. Create `apps/ios/Config/Secrets.Release.xcconfig` (gitignored):
   ```
   LEDGER_SUPABASE_URL = https:/$()/<project-ref>.supabase.co
   LEDGER_SUPABASE_PUBLISHABLE_KEY = <sb_publishable_… key>
   LEDGER_SENTRY_DSN = <credit-card-ledger-apps DSN>
   ```
   and `apps/ios/Config/Identity.xcconfig` (gitignored; copy `Identity.example.xcconfig`): the
   real `LEDGER_BUNDLE_PREFIX`, `LEDGER_PASSKEY_DOMAIN` and `DEVELOPMENT_TEAM`. The repository
   is public, so `Base.xcconfig` holds only neutral defaults, and a Release build that still has
   one fails "Check release config".
2. One-time App Store Connect setup (bundle ids `com.example.ledger` + `.share` are already
   registered with App Groups; Xcode assigns `group.com.example.ledger` on the first archive;
   `.widgets`, the WidgetKit extension, needs the App Groups capability with the same group, which
   automatic signing adds on its first archive or you add under *Identifiers* in the portal):
   create the app record (*Apps → + → New App*, name **Bank Ledger**, SKU `credit-card-ledger`, bundle id
   `com.example.ledger`; the home-screen name is "Bank Ledger", the share extension "Add to Bank Ledger"), then in
   TestFlight an internal group **Bank Ledger Internal** (automatic distribution) and an external
   group **Friends & Family** (public link), and fill *Test Information* (beta description,
   feedback email, privacy policy URL, review contact incl. phone).
3. Release (the API key is the team's one in `~/.appstoreconnect/private_keys`; export
   `ASC_ISSUER_ID`, which has no default, to upload or distribute):
   ```bash
   # Sentry (dSYMs + release ledger-ios@<version>+<build> → credit-card-ledger-apps):
   # SENTRY_AUTH_TOKEN from the shell or the login keychain item ledger-sentry-auth-token,
   # never an xcconfig; SENTRY_ORG / SENTRY_PROJECT from the shell or Secrets.Release.xcconfig.
   # Once per Mac (prompts for the token):
   #   security add-generic-password -U -s ledger-sentry-auth-token -a "$USER" -w
   apps/ios/scripts/testflight.sh                       # test, archive, check, export, Sentry, upload
   node apps/ios/scripts/testflight-distribute.mjs      # Friends & Family + Beta App Review
   git commit --only apps/ios/build-number.json …       # testflight.sh bumps it
   ```
   - The script refuses to run without the release xcconfig, if it points at 127.0.0.1, or
     if it still defines `SENTRY_AUTH_TOKEN` (an Xcode build setting there).
   - Release reads only `Secrets.Release.xcconfig` (never the local `Secrets.xcconfig`): a
     missing key fails the build's "Check release config" phase, and after archiving
     `scripts/release-config-check.sh` asserts with `plutil` on the app and share-extension
     Info.plists (https non-local URL, `production`, publishable key and DSN present; shape
     only, nothing printed). `publish-build.sh` repeats it on the IPA it stages.
   - Sentry unreachable or unconfigured is a warning, never a failed release
     (`scripts/sentry-release.sh`).
   - `apps/ios/scripts/publish-build.sh` instead builds with `--no-upload`, stages the IPA
     **encrypted** (`Ledger.ipa.enc`, `scripts/ipa-crypt.sh`) and `build-meta.json` (no
     identity) on the public `ios-ledger-staged` GitHub release for the TestFlight workflow,
     and commits the build number itself. The key is the login keychain item
     `ledger-ipa-encryption-key` (or `IPA_ENCRYPTION_KEY` in the shell); the workflow decrypts
     with the `testflight` environment secret `IPA_ENCRYPTION_KEY` and checks the bundle id
     against the secret `LEDGER_BUNDLE_ID`. One-time setup (production action, values via
     stdin, never `--body`): `apps/ios/README.md` "TestFlight" and docs/ci-cd.md §4.
4. On each phone, after installing from TestFlight:
   - Sign in.
   - Settings → *SMS go to*: pick the ledger SMS and shared PDFs are filed to (owned ledgers
     only).
   - Settings → *Set up SMS capture*: create **one** automation, *Message contains "Card"*,
     with **Run Immediately** and **Notify When Run on** (results such as "unknown card" or
     "not sent" are only visible that way). Don't add "AED" or "ending" automations; each extra
     keyword fires the intent again for the same alert.
   - Tap **Send test** in Settings and check "Last captured" updates.
   - On a real card alert, confirm a pending transaction appears on the web app. Also check
     once that an alert with lowercase "card" (the ENBD refund wording) triggers the
     automation: Shortcuts' case sensitivity is not yet verified (BACKLOG).
5. **App Review demo account** (Guideline 2.1(a): Beta App Review rejected builds 3 and 6
   because it couldn't sign in). Once, after the `review_demo_ledger` migration is in production:
   ```bash
   scripts/cutover/create-review-demo.sh            # reads .env.cutover; asks before writing
   set -a; . .env.review-demo; set +a
   node apps/ios/scripts/testflight-distribute.mjs --review-account
   ```
   The script creates `app-review@<web-host>` with a generated password
   through the Auth admin API, runs `private.create_review_demo` (an `app-review` ledger it
   alone owns, filled with synthetic statements and SMS dated relative to that day through the
   real ingest paths), and writes the credentials to the gitignored `.env.review-demo` (mode
   600). `--review-account` saves them in Test Information → Beta App Review Information with
   "Sign-in required" on and notes that point the reviewer at *Sign in with a password*.
   Re-running resets the password to the saved one and leaves an existing ledger alone.
   `testflight-distribute.mjs` refuses to submit a build for review while no demo account is set.

---

## 8. Sentry

Two projects (see ARCHITECTURE.md §10):

| Project | Platform | DSN goes to |
|---|---|---|
| `credit-card-ledger-backend` | Deno / Python | `supabase secrets set SENTRY_DSN=…`, Secret Manager `parser-sentry-dsn` |
| `credit-card-ledger-apps` | React / Apple | Vercel `VITE_SENTRY_DSN` (+ `SENTRY_PROJECT=credit-card-ledger-apps` for source maps), iOS `LEDGER_SENTRY_DSN` (+ `SENTRY_PROJECT=credit-card-ledger-apps` for dSYMs) |

Every event carries the tag `service` (edge | parser) in `credit-card-ledger-backend` and `app` (web | ios)
in `credit-card-ledger-apps`, set at SDK init by each runtime. Edge events also carry `function`, parser
events `parser_version`, and iOS events `target` (app | intent | share_extension).

**Local, development and test never report**, in every runtime, even with a DSN set: Edge and
parser skip init when `SENTRY_ENVIRONMENT` is unset, `local`, `development` or `test`; the web
when `VITE_SENTRY_ENVIRONMENT` is empty, one of those, or Vite runs in dev mode; iOS when
`LEDGER_ENVIRONMENT` is one of those (or `dev`) or the build is Debug. Production must set the
environment to `production` (Vercel Preview: `preview`).

**Alerts:**

| Alert | Project | Rule |
|---|---|---|
| New issue | both | Issue alert: "A new issue is created", `environment:production`, notify by email |
| Ops heartbeat | `credit-card-ledger-backend` | Cron monitor `ops-heartbeat`, auto-created by the first check-in (`*/15 * * * *`, 5 min margin), alert on missed or failed check-in |
| DLQ > 0 | `credit-card-ledger-backend` | Issue alert: event tag `ops_issue` starts with `dlq:` (from `ops-monitor`), plus worker DLQ error events, any frequency |
| iOS crash-free < 99% | `credit-card-ledger-apps` | Metric alert: crash-free session rate < 99% over 24 h, filtered `app:ios` (if session alerts can't filter on the tag, filter on the iOS release package `com.example.ledger`) |

Non-production debug triggers to verify delivery (they need a reporting environment such as
`preview` or `ci`, since local never reports):
- Edge: the `?debug_sentry=1` flag.
- Parser: `GET /debug-sentry`, with `X-Parser-Secret`.
- iOS: the Settings → Debug section (Release builds only).
- Web: no trigger yet (ROADMAP).

---

## 9. CI/CD (GitHub Actions)

Full reference: **[docs/ci-cd.md](docs/ci-cd.md)** (workflows, CI jobs, hooks, secrets, WIF
setup, branch protection, rollbacks). Summary:

| Workflow | Trigger | What |
|---|---|---|
| `ci.yml` | PRs, pushes to `main`, manual | Path-filtered jobs `tooling` (actionlint, shellcheck), `supabase` (append-only migration check, `db reset`, pgTAP, DB types drift), `edge` (`deno lint`, `deno fmt --check`, `deno check` and `deno test` against the frozen `deno.lock`), `parser` (ruff, pytest), `web` (tokens, lint, typecheck, test, build), `scraper`, and the aggregator **`ci-ok`**, the only required check |
| `deploy-supabase.yml` | push to `main` touching `supabase/migrations/**`, `supabase/functions/**` or `config.toml`; manual (type the project ref, optional `dry_run`) | pgTAP + deno → `production` env → migration history check (`scripts/ci/check-migrations.sh remote linked`) → `db push --dry-run` → destructive-statement guard → `db push` → `functions deploy` |
| `deploy-parser.yml` | push to `main` touching `services/parser/**`; manual (type `deploy`) | ruff + pytest → `production` env → build/push image → no-traffic tagged revision → `/health` smoke on the tag → 100% traffic |
| `web-smoke.yml` | Vercel Production deployment success; daily; manual | Probes the production web app (title, CSP, security headers, SPA deep link, assets). Vercel's Git integration does the deploy |
| `ios-testflight.yml` | push to `main` touching `apps/ios/**` (not `build-number.json`); manual | Uploads the IPA the pre-push hook staged on `ios-ledger-staged` to App Store Connect, then distributes to "Friends & Family" (§7) |
| `security.yml` | weekly, manual | pip-audit and bandit (parser) |

No workflow runs on macOS: LedgerKit tests, the app compile and the signed release build run on the Mac in the pre-push hook (docs/ci-cd.md).

**Deploys.** Pushes to `main` deploy Supabase and the parser after the `production`
environment's approval (required reviewers need GitHub Pro/Team on a private repo). Set the
repository variable `AUTO_DEPLOY=false` to make push-triggered Supabase runs plan-only and skip
push-triggered parser deploys; manual dispatch still deploys. Every deploy job refuses refs
other than `main`, never cancels midway and writes a rollback note to the run summary.
Migrations are append-only (checked in pre-commit, pre-push, CI and before `db push`): fix
forward with a new migration.

**Hooks** (`bash scripts/install-hooks.sh`): `pre-commit` is fast (staged files only: secrets
guard, append-only migrations, eslint / deno lint / ruff / shellcheck / actionlint);
`pre-push` mirrors CI for the changed areas, then on a `main` push that changes the iOS app
builds and stages the TestFlight IPA. `SKIP_PRE_PUSH=1 git push` skips the hook,
`SKIP_RELEASE=1 git push` skips only the iOS release.

**Secrets and variables** (names only; how to set them: docs/ci-cd.md §4):
`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF` (env `production`);
`GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA` (repo variables; WIF setup in docs/ci-cd.md §5; the parser deploy is WIF-only, there is no
service-account key secret), optional `GCP_PROJECT_ID`; `ASC_KEY_ID`,
`ASC_ISSUER_ID`, `ASC_KEY_P8` (App Store Connect), `IPA_ENCRYPTION_KEY` (staged IPA key) and
`LEDGER_BUNDLE_ID` (env `testflight`); optional `AUTO_DEPLOY`. The deployer SA
needs `run.admin`, `artifactregistry.writer` and `iam.serviceAccountUser` on `ccs-parser@`.

The legacy repository variable `LEGACY_DEPLOYS_ENABLED` is gone (no workflow read it).

---

## 10. Cutover record

Legacy v1 and v2 shared the Supabase project. The cutover is complete and the legacy code has
been removed from the repo. The full runbook (commands, rehearsal notes, rollback table) is in
git history: `git log --diff-filter=D -1 -- scripts/migrate_legacy.py` finds the commit that
removed the legacy code, and its parent (or `cdd77b1`, the `ledger-v2` head before the
removal) still has the runbook, `backend/` and the cutover script. Other sections refer to the
steps by number:

1. **Freeze legacy:** legacy deploy workflows disabled (since deleted), Render
   `ccs-platform` Auto-Deploy off and suspended, legacy Vercel project disconnected from Git,
   Cloud Scheduler `ccs-gmail-watch-renew` paused, Cloud Run `ccs-gmail-relay` left deployed.
2. **Back up:** whole-DB and `public`-data `pg_dump`s plus a GCS bucket listing, kept off-machine.
3. **Upgrade Postgres** (§2.1, §2.7).
4. **Apply the v2 migrations** (`supabase db push`): `…0000_quarantine_legacy` moved every
   legacy table and enum into the `legacy` schema. Data API max rows 2000.
5. **Push function secrets and deploy the functions** (§2.5).
6. **Set Vault** `project_url` and `edge_cron_secret` (§2.4), which switched pg_cron → Edge on.
7. **Migrate data** with the one-off `scripts/migrate_legacy.py` (now removed): metadata
   (profiles, categories, rules, staged category choices, mailboxes, pending member invites),
   secrets (PDF passwords and mailbox refresh tokens into Vault, the MS OAuth client into
   `supabase/functions/.env.production`) and every legacy PDF as `documents(source='legacy')`,
   re-parsed by the worker. Members were then invited through Auth (§2.2).
8. **Drain the worker, check, finalize:** post-import statement checks (now an operations task,
   §11), staged legacy category choices applied, and parity signed off on the
   `legacy_parity_report` (`legacy_lines_missing = 0` for every bank; the explained deltas are
   in docs/audit/02).
9. **Switch the web app** to the `apps/web` Vercel project and update Auth URLs (§2.2, §4).
10. **Point the scraper at v2** (README → Scraper env).
11. **Switch email** to `gmail-push` / `outlook-poll` (§5, §6).
12. **Decommission.** Legacy code removed from the repo: `backend/`, `frontend/`, `deploy/`,
    the legacy CI jobs and git hook steps, `docs/operations/`,
    `docs/security/` and `scripts/migrate_legacy.py` (with its tests). Still to do **outside
    the repo**, once legacy has been read-only for 30 clean days:
    - [ ] Delete the Render service `ccs-platform`, the legacy Vercel project, the Cloud Run
      `ccs-gmail-relay` service and its Cloud Scheduler job, and the legacy GCS bucket (export
      it first if you want a cold copy). Until then keep Render **Auto-Deploy off** and the
      legacy Vercel project **disconnected from Git**: both would now try to build a `main`
      without `backend/` or `frontend/` and fail.
    - [x] `LEGACY_DEPLOYS_ENABLED` deleted (nothing read it).
    - [ ] Shred the cutover-only secrets: `rm -P .env.cutover` and the legacy GCS reader SA key.
      Keep `supabase/functions/.env.production` (or move it to a password manager); it is the
      only place `CRON_SECRET` is readable.
    - [ ] Optionally `select cron.unschedule('ledger-legacy-choices')` (in a migration); it
      also unschedules itself.
    - Dropping the `legacy` schema is a separate, explicit decision. Take a final `pg_dump`
      first. Until then it stays untouched (no client role can read it).

**Rollback.** There is no rollback to legacy from this tree. While the Render service still
exists (suspended), the legacy rollback procedure in the runbook's git history applies (move
the `legacy` tables back to `public`, resume Render, repoint the domain, Pub/Sub and scraper).
After the decommission, restore from the backups of step 2 or the final dump.

**Local secret files** (all gitignored, mode 600; values never go in the repo or the shell
history):

| File | Holds | Used for |
|---|---|---|
| `supabase/functions/.env.production` | every function secret (§2.5), incl. `CRON_SECRET` | function secrets and Vault `edge_cron_secret` (§2.4, §2.5) |
| `services/parser/.env.production` | `PARSER_SECRET` (same value as above), `PARSER_ALLOWED_HOSTS`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Secret Manager `parser-secret` / `parser-sentry-dsn` (§3). Never uploaded (`.gcloudignore`) |
| `apps/web/.env.production.local` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Vercel env (§4) |
| `scraper/.env` | `CCS_SCRAPER_SUPABASE_PUBLISHABLE_KEY` (+ service tokens, bank credentials) | `ccs-scraper upload` (`apikey` header) |
| `.env.cutover` | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `LEDGER_DB_URL`, …; `SUPABASE_SERVICE_ROLE_KEY` is legacy (kept until §2.8 step 3, unused by the code) | cutover scripts and one-off admin calls (secret key on `apikey` only, never from a browser) |
| `apps/ios/Config/Secrets.Release.xcconfig` | `LEDGER_SUPABASE_URL`, `LEDGER_SUPABASE_PUBLISHABLE_KEY`, `LEDGER_SENTRY_DSN`, `LEDGER_ENVIRONMENT` (all required: Release has no fallback); optionally `SENTRY_ORG`/`SENTRY_PROJECT` when the shell doesn't set them. Never `SENTRY_AUTH_TOKEN`: it lives in the shell or the login keychain item `ledger-sentry-auth-token` (BACKLOG IOS-21r) | TestFlight builds (§7) |
| `apps/ios/Config/Identity.xcconfig` | `LEDGER_BUNDLE_PREFIX`, `LEDGER_PASSKEY_DOMAIN`, `DEVELOPMENT_TEAM` (identifiers, not secrets, kept out of the public repository) | every signed build; `testflight.sh`, `testflight-distribute.mjs` (§7) |
| login keychain item `ledger-ipa-encryption-key` | the staged-IPA encryption key (same value as the `testflight` secret `IPA_ENCRYPTION_KEY`) | `publish-build.sh` (§7) |

### 10.1 Release 2026-10-08 (main `10703b4`, iOS build 5)

Passkeys + code-only sign-in, Claude rules, and the database / Edge / parser P2–P3 backlog.

1. Backup: `data/backups/prerelease-{schema,data}-20261008T153826Z.sql` (gitignored).
2. Edge secret `ALLOWED_ORIGINS=https://<web-host>` (CORS and `member-invite`
   redirects); `SENTRY_RELEASE=10703b4`.
3. Push to `main`: CI, Deploy Parser (2026.10.2 on Cloud Run) and Vercel (passkey UI,
   `/.well-known/apple-app-site-association`, which Apple's CDN serves) succeeded. Deploy Supabase
   failed at `supabase link` (token permissions, below), so migrations
   `20261009000100`–`20261009100100` (6, 31 in total) went in with `supabase db push --db-url`
   and all 9 functions (new: `member-invite`) with `supabase functions deploy --use-api`.
   Smoke: every function 401 without auth; `worker` 202 and `ops-monitor` 200 with `x-cron-secret`.
4. Re-parse: the 32 FAB and Mashreq documents were requeued for parser 2026.10.2. Recon went from
   FAB 16 ok / 4 fail and Mashreq 12 warn to **FAB 20 ok, Mashreq 12 ok**. Transaction counts
   (FAB 1099, Mashreq 1233), debit totals, manual categories and orphans (0) are unchanged;
   38 Mashreq transactions now carry their foreign currency and rate.
5. iOS build 5 (Associated Domains `webcredentials:<web-host>`, passkeys)
   built and signed locally with `ASC_SIGN_WITH_KEY=1` (Xcode had no signed-in account, and the
   API key added the capability to the App ID), staged, uploaded by `ios-testflight.yml`, and
   attached to "Friends & Family" behind build 3's review.

**CI token permissions.** `supabase link` (the first step of deploy-supabase) needs more than
deploying does: it reads `/v1/projects/{ref}/api-keys?reveal=true`, and the PostgREST, Auth and
network-restriction config. A fine-grained token for CI needs: Project read, **API keys read
(including secret keys)**, Database config read, Auth config read, Data API (PostgREST) config read,
network restrictions read, Edge Functions read/write, Edge Function secrets read/write.

### 10.2 Release 2026-10-09 (main `7358cde`, iOS build 6)

Backup `data/backups/prerelease2-*-20261008T183529Z.sql`. Migrations `20261010000100`–`…0600` (37 in
total) via `supabase db push --db-url`; all 9 functions deployed (smoke: 401 unauthenticated, worker
202 with the cron secret); parser 2026.10.3 (`/health`); web on Vercel; bank logos uploaded
(`scripts/brand/upload-bank-logos.sh`, all six 200 `image/png`); one private merchant mask inserted
as `postgres` (0 client-visible matches afterwards, 28 transactions re-labelled) and the seed rule
naming that merchant deleted; iOS build 6 uploaded and submitted to "Friends & Family". The CI
Deploy Supabase job failed at `supabase migration fetch --linked` (investigate; nothing was pending).

---

## 11. Operations

- **Statements with impossible dates** (for example after a parser fix to year or amount
  handling; the cutover's post-import check). As `postgres` in psql, expect 0 rows:
  ```sql
  select a.profile_code, a.bank_code, s.stmt_code, s.doc_code, s.statement_date,
         s.period_start, s.period_end, s.due_date, d.parser_version
  from public.statements s
  join public.accounts a on a.profile_code = s.profile_code and a.account_code = s.account_code
  left join public.documents d on d.profile_code = s.profile_code and d.doc_code = s.doc_code
  where s.status = 'active' and s.kind = 'statement'
    and (s.statement_date > current_date + 31
         or s.period_end - s.period_start > 100
         or s.due_date < s.statement_date);
  ```
  Re-parse the documents (`requeue_documents`, below). A re-parse that corrects the year
  withdraws its evidence from the bad statement, which is retired (`superseded`). If one stays
  `active` (it came from another document), supersede it through one of the `period_overlap`
  reviews that list it, then dismiss the remaining ones:
  ```sql
  select review_code from public.match_reviews
  where status = 'open' and reason = 'period_overlap'
    and candidates @> jsonb_build_array(jsonb_build_object('stmt_code', '<stm_stale>'));
  select public.resolve_review('<rev_one_of_them>', jsonb_build_object('supersede', '<stm_stale>'));
  select public.resolve_review('<rev_each_other>', '{"dismiss": true}'::jsonb);
  ```
- **Investment images:** migration `20261021070429` creates the public `investment-images`
  bucket; the five photos in `assets/investments/` are uploaded by hand with
  `scripts/brand/upload-investment-images.sh` (`SUPABASE_URL` + `SUPABASE_SECRET_KEY` from
  `.env.cutover`; a production action). Without them the apps show a plain placeholder.
- **Bank logos:** migration `20261010000100` creates the public `bank-logos` bucket and sets
  `banks.logo_path = '<bank_code>.png'`; the images themselves are uploaded by hand (no client
  can write the bucket). From the repo root, after a yes in chat (it writes to production):
  `for b in ADCB EIB ENBD FAB MASHREQ SIB WIO; do supabase storage cp assets/banks/$b.png ss:///bank-logos/$b.png --experimental --linked; done`
  (or Dashboard → Storage → `bank-logos` → Upload). Check one at
  `https://<ref>.supabase.co/storage/v1/object/public/bank-logos/FAB.png`. A bank without an
  image just shows the client's fallback; to change a file name, update `banks.logo_path`.
  Uploaded since: `SWQ`, `ZRD`, and `KITE` / `COIN` (Zerodha Kite and Zerodha Coin, 28 Oct 2026,
  `20261028054048`); a new bank's logo goes up the same way before its migration deploys.
- **Private merchant masks** (ARCHITECTURE §5). Database owner only, as `postgres` in psql or the
  SQL editor (a production write: ask first). Never put a real pattern in the repository,
  a migration, a test or a doc:
  ```sql
  insert into private.merchant_masks (pattern, replacement_merchant_name, replacement_category_name)
  values ('<case-insensitive regex>', '<generic name>', '<category name or null>');
  -- applied at once by trigger; returns nothing. Check (expect 0):
  select count(*) from public.transactions where description ~* '<same regex>';
  ```
  Rejected with `22023`: an invalid regex, one matching empty text, embedded options, or a
  replacement that matches its own pattern. Re-run by hand with
  `select private.apply_merchant_masks();`. `update private.merchant_masks set active = false …`
  stops future masking but does not unmask; originals are in `private.masked_originals`.
- **A replaced card (SIB 9218 → new number, 2026-10).** Deploy parser 2026.10.3 and migration
  `20261010000500`, then run the scraper (it now exports every SIB card the portal lists; set
  `SIB_CARD_LAST4S` to limit it). The new card's history extract joins the existing SIB account
  automatically when its first transaction is no earlier than 31 days before the account's last
  line (9218's last is 2026-08-10) and the card type matches; 9218 becomes `replaced` and keeps
  its transactions. If the new number is already known (for example from an SMS), or to do it
  up front, the owner registers it:
  `select public.add_replacement_card('<prf_…>', '<crd_ of 9218>', '<new last4>');`
  (it also re-processes SMS held as `unknown_card` for that number). Check with
  `select last4, status, account_code from public.cards where bank_code = 'SIB';` — one account,
  two cards. If the new card had already landed on a second account, `add_replacement_card`
  refuses (`23505`); move it by hand only after a backup.
- **Re-parse after a parser fix:** deploy the parser, then `select requeue_documents('<prf_…>')`
  as an owner (or from Cards & Statements → documents in the web app). Re-ingest is in place (kept lines take the new parse's kind, card and description, 20261121142038), so codes, categories and
  notes survive.
  - Parser 2026.10.7 (FAB VAT rows become AED lines): requeue every profile with FAB documents.
    Check, expect 0: `select count(*) from public.statement_lines l join public.accounts a using (account_code)
    where a.bank_code = 'FAB' and l.is_current and l.kind = 'fee' and l.currency_original <> 'AED';`
- **DLQ:** inspect with `select msg_id, message from pgmq.q_parse_document_dlq;` (`dlq_reason`
  is inside `message`). Fix the cause, then (service role, e.g. the SQL editor):
  - `select public.requeue_dlq('<queue>', 100);` moves messages back with a fresh attempt
    count; for `parse_document` it also re-opens the failed documents. (`requeue_documents`
    still works per profile.)
  - `select public.drain_dlq('<queue>');` archives them instead (kept in `pgmq.a_<queue>_dlq`).
    Never `pgmq.delete` or purge a queue by hand: archive (`pgmq.archive`).
  - `<queue>` is `parse_document`, `llm_categorize`, `sms_fallback` or `storage_cleanup`.
- **Batch job errors:** `select * from private.job_errors order by created_at desc limit 50;`
  (per-profile failures of `nightly`, `enqueue_llm_categorize`, `recategorize_stale`,
  `reestimate_pending_fx`; kept 30 days, counted in `ops_health.job_errors_24h`).
- **Promote an LLM SMS template:** an approved proposal parses only its own profile's messages.
  To make it global: `select public.promote_sms_template('<tpl_…>');`.
- **Archive a profile:** an owner calls `select public.delete_profile('<prf_…>', '<profile key>');`.
  It archives: nothing is deleted (data, PDFs and Vault secrets stay), its service tokens are
  revoked and its mailboxes disabled, and it disappears from every client. Undo with
  `select public.restore_profile('<prf_…>');` (service role).
- **Super admins:** `select * from private.super_admins;` (emails, matched once confirmed in
  Auth). They read every active ledger and write only their own.
- **New SMS format:** add a template row in a guarded content migration (CLAUDE.md §1.9) with
  at least one `examples` entry (required). The validation trigger proves it parses, and the
  unparsed messages from its senders re-run automatically. Or approve an LLM proposal in the Review inbox.
- **Add a member:** owner calls the `member-invite` Edge Function (or adds the email in Settings → Members, then Dashboard → Authentication
  → Users → Invite user; §2.2). Sign-ups stay off.
- **Secret rotation:**
  - `CRON_SECRET`: replace the line in `supabase/functions/.env.production`, then run
    `scripts/cutover/set-edge-secrets.sh` and `scripts/cutover/set-vault-secrets.sql` (§2.4)
    back to back. Cron calls get 401 in between.
  - `PARSER_SECRET`: see §3.
  - Service tokens: revoke and re-create in Settings.
  - OAuth clients: rotate in Google or Azure, update the file, then `set-edge-secrets.sh`.
    A new *Google* client invalidates the stored Gmail refresh tokens (§5 item 6).
  - Mailbox tokens: Set refresh token in Settings.
- **Backups:** the free tier has no downloadable automated backups. Take a monthly
  `supabase db dump --linked -f ledger-$(date +%F).sql` (schema) and `--data-only` (data). The
  PDFs are also on the laptop (`scraper/downloads`) and in email.
- **Pause protection:** if the project pauses, `ops-heartbeat` misses and alerts. Restore it
  from the dashboard.
