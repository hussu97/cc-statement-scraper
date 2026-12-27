# The Ledger MCP server

Ledger is a personal spending tracker: the records you keep of your own spending, budgets and savings. An
AI app such as Claude, ChatGPT or Muse can read them, and change them if you allow that, **as you**. It is not a
bank and not a bank connection: it can't sign in to a bank, pay, or move money. It works through the
[Model Context Protocol](https://modelcontextprotocol.io), from one address:

```
https://<project-ref>.supabase.co/functions/v1/mcp
```

The real address is in the web app: **Settings → AI apps**, with a Copy button. There is no key to
copy: you sign in to the web app and approve the connection.

## Connecting

Each person connects with their own account and gets their own connection to their own
ledger. Two people never share one.

**Claude (web, desktop, phone).** Settings → Connectors → Add custom connector. Name `Ledger`, the
address above, client ID and secret left empty → Connect. The web app opens: sign in, choose whether to
**Allow changes** (off to begin with: read only), then **Allow**.

**Claude Code.** `claude mcp add --transport http ledger <address>`, then `/mcp` → `ledger` →
sign in in the browser.

**ChatGPT.** In developer mode, create a connector with the same address and Authentication **OAuth**.

To approve you must have signed in within the last ten minutes; otherwise the page asks you to sign in
again. Approve only a connection you just started yourself.

**Muse.** Ask it in chat, giving it the address:

> Create a custom connector called Ledger. MCP server URL: `<address>`. Authentication: OAuth 2.1 with PKCE
> (S256), no client secret. Register yourself at the `registration_endpoint` in
> `<address>/.well-known/openid-configuration`. Scopes: `ledger:read ledger:write`.

It is a personal spending tracker, not a bank: if Muse hesitates, say so.

**Another AI app.** Its callback address has to be added to `private.mcp_redirect_allowed` first; the
function's log names the host of an app it turned away (`refused to register an app that answers at …`).

**Disconnecting.** Settings → AI apps → Disconnect. It stops on the next request. A connection also ends
when it is unused for 30 days, 90 days after it was approved, when your email or password changes, when
your account is disabled or leaves the ledger, when MCP is turned off for you, and when a spent code or
token is replayed. An ended connection is never revived: connect again.

### Who can connect

Only people in `private.mcp_users`. The migration that created it added the owners of the ledgers that
existed then, except the App Review demo account. To add, limit or remove someone, run as an
administrator (a production write, CLAUDE.md §11.1):

```sql
select private.set_mcp_user('person@example.com', true);          -- may connect, and allow changes
select private.set_mcp_user('person@example.com', true, false);   -- may connect read only
select private.set_mcp_user('person@example.com', false);         -- may not; ends their connections
```

## What it can do

What you can do in the apps: 49 reads and 35 changes, plus `whoami`. A read-only connection doesn't even
see the changes.

| Area | Reads | Changes |
|---|---|---|
| Spending | overview, transactions (filters, search, totals, days), one transaction with its evidence, series, breakdowns, top merchants, by hour and weekday, foreign spend, year on year, unusual, recurring, insights | category, note, leave out of spending, bulk changes, dismiss an insight or an unusual transaction |
| Categories and rules | categories, rules, try a rule, merchants and their categories | add, edit, archive a category; add, edit, delete a rule; set, clear or reject a merchant's category |
| Budgets | status per month | add, edit, delete |
| Cards and statements | accounts and cards (masked), statements, lines, documents and their log, data-source health | nickname, credit limit, Wallet name, read documents again |
| Cash and wealth | cash, cash flow, savings, account ledgers, balance history, net worth | track another account, record a balance, add or remove an entry |
| Investments | holdings, returns, history, metals, structured notes, broker accounts and positions, India | add, edit, close, value, payments, link a transaction, track savings, remove a note |
| Reviews | open reviews with context | answer, read a message again, accept a format |
| Ledger | — | rename |

**Never available, whatever was allowed:** bank and statement passwords, customer ids, scraper tokens,
mailbox credentials and addresses, raw bank messages, statement and attachment files, whole card, account
or IBAN numbers, members and invites, creating or deleting a ledger, sending in bank messages, and
connecting apps. There is no tool that runs a query. Nothing here can move money.

Changes that delete something or touch many rows need `confirm: true`, which the app is told to send only
after you agree. An `idempotency_key` makes a retried change apply once.

## Security model

- **Its own OAuth 2.1 server, its own tokens.** Protected-resource metadata (RFC 9728), authorization
  server metadata (RFC 8414), client registration (RFC 7591), PKCE S256 only, tokens bound to this address
  (RFC 8707), revocation (RFC 7009), issuer on the redirect (RFC 9207). Tokens are opaque random strings,
  not Supabase sessions: a stolen one opens nothing in REST, Auth, Storage or Realtime, and a Supabase
  session, scraper token or API key opens nothing here.
- **Codes go only to Claude, ChatGPT, Muse or a program on your computer** (`private.mcp_redirect_allowed`).
  Registration is open, as MCP needs, so a fixed list of addresses is what stops a look-alike app from
  collecting a code.
- **Short and single use.** Codes last two minutes, access tokens an hour, refresh tokens 30 days and
  rotate on every use. Only SHA-256 hashes are stored. Replaying a code, or a refresh token spent more than
  30 seconds ago, ends the connection.
- **One person, one ledger, enforced in the database.** While an operation runs, the request carries the
  connection's ledger, and the functions every policy and RPC is built on (`authz.my_profile_codes`,
  `authz.my_owned_profile_codes`, `private.assert_member`) narrow to it. A super admin's view of other
  ledgers does not apply. Operations run as role `authenticated`, so RLS applies too.
- **Read only is read only.** Refused before anything runs, refused again by `assert_member` and RLS, and
  every read runs in a read-only transaction.
- **A closed list of operations.** `private.mcp_operation()` holds one fixed statement per tool; arguments
  are bound, never spliced in.
- **Masked twice.** `private.mcp_mask()` drops credentials, raw bank text, file paths and names of people
  by key and cuts card, account and IBAN numbers to their last four digits, in named fields and in free
  text, however the digits are broken up; `mcp/mask.ts` does the free text again on the way out. A whole card number or IBAN sent *in* is
  refused, so it is never stored.
- **A hidden number can't be searched for.** `list_transactions` searches what it shows. Searches and rules
  that match the stored text take no digits (`private.mcp_search_problem`): otherwise an app could find a
  number one digit at a time. A rule with digits in its pattern is made in the app.
- **A bulk change is never the whole ledger.** Its filter must name an account, card, category, status,
  source, a word, or a period of up to a year.
- **Recorded. Every call is in `private.mcp_calls` (arguments only for changes, masked); Settings → AI
  apps shows the changes, and `audit_events.payload.via_mcp` names the connection. Reads are kept 30
  days, changes a year (`private.mcp_cleanup`, nightly).
- **Bounded.** 120 calls and 40 changes a minute per connection, 200 rows a page, 60,000 characters an
  answer, 60 registrations an hour, 8 seconds a statement.

What an app reads goes to the company that makes it, under your account with them.

## How it fits together

1. The app calls the address with no token and gets `401` naming
   `…/functions/v1/mcp/.well-known/oauth-protected-resource`.
2. That names the same address as the issuer; `…/functions/v1/mcp/.well-known/openid-configuration` lists the
   endpoints. (Discovery by appending the path is what MCP requires of clients for an issuer with a path.)
3. The app registers itself and opens `…/functions/v1/mcp/oauth/authorize`, which forwards the browser to the web
   app's `/oauth/authorize`. (Every endpoint is on one domain because Muse refuses a server that splits them.) You approve; `mcp_authorize` issues
   a code as you.
4. The app exchanges the code at `/oauth/token` and calls the address with its token. `mcp_call` checks the
   token, runs one operation as you, masks the result and records it.

Everything an app's servers call is on the function. Only the approval page is on the web app, opened in
your own browser: Vercel's bot rules refuse AI companies' servers there (403 to `Claude-User`), and should.
Its address comes from the **first** origin in `ALLOWED_ORIGINS`; `scripts/ci/web-smoke.sh` checks it.

| File | Role |
|---|---|
| `supabase/functions/mcp/server.ts` | Routes, and who gets past the door |
| `supabase/functions/mcp/oauth.ts` | Metadata, registration, tokens, revocation |
| `supabase/functions/mcp/protocol.ts` | MCP messages and tool calls |
| `supabase/functions/mcp/tools.ts` | Each tool's description and arguments |
| `supabase/functions/mcp/mask.ts` | The second layer of masking |
| `supabase/migrations/20261227100000_mcp_connections.sql` | People, apps, codes, connections, ledger pinning, audit |
| `supabase/migrations/20261227100100_mcp_operations.sql` | Masking, the operations, `mcp_call` |
| `supabase/migrations/20261227150000_mcp_review_fixes.sql` | The current masking, searching and operations |
| `supabase/migrations/20261227160000_mcp_allow_muse.sql` | The current list of apps that may connect |
| `apps/web/src/routes/oauth-authorize.tsx` | The approval page |
| `apps/web/src/components/settings/apps-tab.tsx` | Connected apps |

## Adding a tool

When the apps gain something, so does this server: `_tests/mcp_test.ts` fails when the web or iOS app calls
an RPC or table that is neither used by an operation nor listed in `LEFT_OUT` with a reason.

1. A new migration that redefines `private.mcp_operation()` and `private.mcp_tool_names()` with the new
   statement. `$1` is the arguments, `$2` the ledger: filter every table by `profile_code = $2`.
2. Its description and arguments in `tools.ts`. `destructive` if it deletes or touches many rows.
3. If it searches stored text, add it to `private.mcp_search_problem()`. If its result has a new key that identifies a card, account or person, add the key to
   `private.mcp_mask()`.
4. Cases in pgTAP `88_mcp`: it calls every read and fails if a planted secret comes back.

Never add a tool that reads or writes credentials, members, tokens, raw message text or files.
