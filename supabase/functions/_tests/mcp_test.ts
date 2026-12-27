// The MCP server's code half (docs/mcp.md): the door, the tool list against the database's and the
// apps', argument checks, and the second layer of masking. The database half is pgTAP 88_mcp.

import { assert, assertEquals, assertMatch, assertRejects } from "jsr:@std/assert@1.0.13";
import { carriesAccountNumber, maskJson, maskText } from "../mcp/mask.ts";
import { handler, route } from "../mcp/server.ts";
import { extraProblem, fit, instructions } from "../mcp/protocol.ts";
import { pkceChallenge } from "../mcp/oauth.ts";
import { jsonSchema, problem, type Schema, TOOL_BY_NAME, TOOLS } from "../mcp/tools.ts";
import { scrubString } from "../_shared/sentry.ts";
import { HttpError } from "../_shared/http.ts";

Deno.env.set("SUPABASE_URL", "https://ref.example.co");
Deno.env.set("ALLOWED_ORIGINS", "https://ledger.example.app, https://other.example.app");
const BASE = "http://edge/mcp";

const root = new URL("../../../", import.meta.url);
const read = (p: string) => Deno.readTextFileSync(new URL(p, root));
function files(dir: string, ext: RegExp): string[] {
  return [...Deno.readDirSync(new URL(dir, root))].flatMap((e) =>
    e.isDirectory ? files(`${dir}${e.name}/`, ext) : ext.test(e.name) ? [`${dir}${e.name}`] : []
  );
}

/** The newest migration that defines `private.<fn>`, from that point on. */
function newestDefinition(fn: string): string {
  const all = files("supabase/migrations/", /\.sql$/).sort().map(read).filter((s) =>
    s.includes(`function private.${fn}(`)
  );
  const s = all[all.length - 1];
  return s.slice(s.lastIndexOf(`function private.${fn}(`));
}

Deno.test("the tools here and the operations in the database are the same, reads and writes alike", () => {
  const sql = newestDefinition("mcp_operation");
  const ops = [...sql.matchAll(/when '([a-z_]+)' then return query select (true|false), \$q\$/g)].map((m) =>
    `${m[1]}:${m[2]}`
  );
  assertEquals(TOOLS.map((t) => `${t.name}:${t.write}`).sort(), ops.sort());
  const names = newestDefinition("mcp_tool_names").split("$$")[1].match(/'([a-z_]+)'/g)!.map((s) => s.slice(1, -1));
  assertEquals(names.sort(), TOOLS.map((t) => t.name).sort());
});

// Everything the web and iOS apps can do is a tool, or is left out here for a reason.
const LEFT_OUT: Record<string, string> = {
  banks: "part of get_filter_options",
  create_service_token: "credentials stay with a person",
  revoke_service_token: "credentials stay with a person",
  set_profile_secret: "bank statement passwords and customer ids",
  list_profile_secrets: "bank statement passwords and customer ids",
  set_mailbox_secret: "mailbox credentials",
  list_profile_members: "who can see the ledger stays with a person",
  remove_profile_member: "who can see the ledger stays with a person",
  cancel_profile_invite: "who can see the ledger stays with a person",
  create_profile: "a connection belongs to one ledger",
  delete_profile: "deleting a ledger stays with a person",
  ingest_sms: "bank evidence comes from the bank, never from an AI app",
  ingest_wallet_transactions: "bank evidence comes from the bank, never from an AI app",
  add_holding_attachment: "files are not reachable",
  remove_holding_attachment: "files are not reachable",
  activity_export: "a CSV download; list_transactions reads the same rows",
  activity_summary: "get_transactions_summary answers it",
  mcp_authorization_details: "approving a connection stays with a person",
  mcp_authorize: "approving a connection stays with a person",
  mcp_connections: "managing connections stays with a person",
  mcp_disconnect: "managing connections stays with a person",
  service_tokens: "credentials stay with a person",
  email_mailboxes: "read as get_ingestion_health; changed by a person",
  email_routes: "read as get_ingestion_health; changed by a person",
  email_events: "names files and addresses",
  profile_members: "who can see the ledger stays with a person",
};

Deno.test("every RPC and table the apps use is a tool or is left out for a reason", () => {
  const src = [...files("apps/web/src/", /(?<!\.test)\.tsx?$/), ...files("apps/ios/LedgerKit/Sources/", /\.swift$/)]
    .map(read).join("\n");
  const used = new Set([
    ...[...src.matchAll(/\brpc\(\s*"([a-z_0-9]+)"/g)].map((m) => m[1]),
    ...[...src.matchAll(/(?<!storage)\.from\("([a-z_]+)"\)/g)].map((m) => m[1]),
  ]);
  assert(used.size > 60, `found only ${used.size}`);
  const sql = newestDefinition("mcp_operation");
  const missing = [...used].filter((u) => !LEFT_OUT[u] && !new RegExp(`public\\.${u}\\b`).test(sql)).sort();
  assertEquals(missing, [], "add a tool (docs/mcp.md), or say in LEFT_OUT why not");
});

Deno.test("no operation reads credentials, message text or files", () => {
  const def = newestDefinition("mcp_operation");
  const sql = def.slice(0, def.indexOf("$fn$;")).replace(/^\s*--.*$/gm, "");
  assert(sql.length > 10_000);
  const never =
    /\b(service_tokens|vault|\w*secret\w*|token_hash|storage\w*|first6|account_number|iban|sync_state|auth\.\w+|execute|holder_name|raw|private\.\w+)\b/;
  assertEquals(never.exec(sql.slice(sql.indexOf("case p_tool")))?.[0], undefined);
  assertEquals([...sql.matchAll(/\b([a-z]+)\.body\b/g)].map((m) => m[1]), ["i"], "only an insight's own text");
});

Deno.test("the door: nothing but an access token this server issued gets in", async () => {
  const post = (h: Record<string, string>, body = "{}") =>
    handler(new Request(BASE, { method: "POST", headers: h, body }));
  for (
    const auth of [
      undefined,
      "Bearer ",
      "Bearer eyJhbGciOi.eyJzdWIi.sig",
      "Bearer ccs_" + "a".repeat(64),
      "Bearer sb_secret_x",
      "Bearer blmr_" + "a".repeat(64),
      "Bearer blmc_" + "a".repeat(64),
      "Bearer blma_short",
      "Basic abc",
    ]
  ) {
    const r = await post(auth ? { authorization: auth } : {});
    assertEquals(r.status, 401, String(auth));
    assertMatch(
      r.headers.get("www-authenticate")!,
      /resource_metadata="https:\/\/ref\.example\.co\/functions\/v1\/mcp\/\.well-known\/oauth-protected-resource"/,
    );
    assertEquals(r.headers.get("cache-control"), "no-store");
    await r.body?.cancel();
  }
  // Never from the address: it would end up in logs.
  assertEquals(
    (await handler(new Request(`${BASE}?access_token=blma_${"a".repeat(64)}`, { method: "POST" }))).status,
    401,
  );
  assertEquals((await handler(new Request(`${BASE}/blma_${"a".repeat(64)}`, { method: "POST" }))).status, 404);
  const good = { authorization: "Bearer blma_" + "a".repeat(64) };
  assertEquals((await post({ ...good, origin: "https://evil.example.com" })).status, 403);
  assertEquals((await post({ ...good, "mcp-protocol-version": "1999-01-01" })).status, 400);
  assertEquals((await post(good, "{")).status, 400);
  await assertRejects(() => post(good, `"${"x".repeat(100_001)}"`), HttpError, "too large");
  assertEquals((await handler(new Request(BASE, { headers: good }))).status, 405);
});

Deno.test("metadata: this function is the resource and its own issuer; only the approval page is on the web app", async () => {
  const r = await handler(new Request(`${BASE}/.well-known/oauth-protected-resource`));
  const m = await r.json();
  assertEquals(m.resource, "https://ref.example.co/functions/v1/mcp");
  assertEquals(m.authorization_servers, [m.resource]);
  for (const doc of ["openid-configuration", "oauth-authorization-server"]) {
    const as = await (await handler(new Request(`${BASE}/.well-known/${doc}`))).json();
    assertEquals(as.issuer, m.resource);
    // One domain for every endpoint: Muse refuses a sign-in that starts anywhere else.
    for (const k of Object.keys(as).filter((k) => k.endsWith("_endpoint"))) {
      assert(as[k].startsWith(`${m.resource}/oauth/`), k);
    }
    assertEquals(as.token_endpoint, "https://ref.example.co/functions/v1/mcp/oauth/token");
    assertEquals(as.code_challenge_methods_supported, ["S256"]);
    assertEquals(as.token_endpoint_auth_methods_supported, ["none"]);
  }
  assertEquals(await (await handler(new Request(`${BASE}/oauth/jwks`))).json(), { keys: [] });
  const go = await handler(
    new Request(`${BASE}/oauth/authorize?state=a%2Fb&redirect_uri=https%3A%2F%2Fevil.example.com`),
  );
  assertEquals(go.status, 302);
  assertEquals(
    go.headers.get("location"),
    "https://ledger.example.app/oauth/authorize?state=a%2Fb&redirect_uri=https%3A%2F%2Fevil.example.com",
    "always the approval page, with the request untouched",
  );
  assertEquals(["/mcp", "/mcp/", "/functions/v1/mcp", "/mcp/oauth/token", "/mcpx"].map(route), [
    "/",
    "/",
    "/",
    "/oauth/token",
    "/mcpx",
  ]);
});

Deno.test("the OAuth endpoints refuse malformed requests before touching the database", async () => {
  const form = (body: string, type = "application/x-www-form-urlencoded") =>
    handler(new Request(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": type }, body }));
  const error = async (r: Promise<Response>) => (await (await r).json()).error;
  const code = "blmc_" + "a".repeat(64);
  const client = `client_id=mcl_${"a".repeat(26)}`;
  assertEquals(await error(form(`grant_type=password&${client}`)), "unsupported_grant_type");
  assertEquals(await error(form("{}", "application/json")), "invalid_request");
  assertEquals(
    await error(form(`grant_type=authorization_code&code=${code}&${client}`)),
    "invalid_request",
    "PKCE is not optional",
  );
  assertEquals(
    await error(form(`grant_type=authorization_code&${client}&code=x&code_verifier=${"v".repeat(43)}`)),
    "invalid_grant",
  );
  assertEquals(
    await error(form("grant_type=refresh_token&refresh_token=a&refresh_token=b")),
    "invalid_request",
    "repeated parameters",
  );
  assertEquals(await error(form("grant_type=refresh_token&resource=https://evil.example.com")), "invalid_target");
  assertEquals(await error(form("grant_type=refresh_token&client_id=%00")), "invalid_client");
  assertEquals(await error(form(`grant_type=authorization_code&${client}&redirect_uri=%00`)), "invalid_grant");
  const reg = (b: unknown) =>
    handler(new Request(`${BASE}/oauth/register`, { method: "POST", body: JSON.stringify(b) }));
  assertEquals(await error(reg({})), "invalid_redirect_uri");
  assertEquals(await error(reg([])), "invalid_client_metadata");
  assertEquals(
    await error(reg({ redirect_uris: ["http://localhost/cb"], client_name: "a\0" })),
    "invalid_client_metadata",
  );
  // RFC 7636 appendix B
  assertEquals(
    await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
});

Deno.test("an oversized body is refused before it is read", async () => {
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(c) {
      sent += 65_536;
      c.enqueue(new Uint8Array(65_536));
    },
  });
  const req = new Request(`${BASE}/oauth/register`, { method: "POST", body: endless });
  await assertRejects(async () => await handler(req), HttpError, "too large");
  assert(sent < 1_000_000, `read ${sent} bytes`);
});

Deno.test("arguments are checked against the schema", () => {
  const p = (tool: string, a: unknown) => problem(TOOL_BY_NAME.get(tool)!.input, a);
  assertEquals(p("get_overview", {}), null);
  assertMatch(p("get_overview", { month: "2026-10-02" })!, /format/);
  assertMatch(p("get_overview", { profile_code: "prf_x" })!, /not a field/);
  assertMatch(p("get_overview", JSON.parse('{"__proto__": 1}'))!, /not a field/);
  assertMatch(p("list_transactions", { limit: 5000 })!, /1 to 200/);
  assertMatch(p("get_transaction", {})!, /required/);
  assertMatch(p("get_transaction", { txn_code: "txn_1' or 1=1" })!, /format/);
  assertMatch(p("get_transaction", { txn_code: `txn_${"a".repeat(26)}\n` })!, /format/);
  assertMatch(p("add_tracked_account", { bank_code: "FAB", kind: "current", last_digits: "310001774411" })!, /format/);
  assertMatch(p("delete_budget", { budget_code: `bud_${"a".repeat(26)}` })!, /confirm is required/);
  assertEquals(p("update_transaction", { txn_code: `txn_${"a".repeat(26)}`, notes: null }), null);
  assertMatch(p("update_rule", { rule_code: `rul_${"a".repeat(26)}`, pattern: null })!, /null/);
  assertMatch(p("update_transaction", { txn_code: `txn_${"a".repeat(26)}`, notes: "a\0" })!, /unusable/);
  for (const filter of [{ q: "" }, { q: " , " }, { from: "0001-01-01" }, { from: "2020-01-01", to: "2026-12-31" }]) {
    assertMatch(
      extraProblem("bulk_update_transactions", { patch: { exclude_from_spend: true }, filter })!,
      /whole ledger/,
    );
  }
  assertEquals(
    extraProblem("bulk_update_transactions", { patch: { exclude_from_spend: true }, filter: { q: "taxi" } }),
    null,
  );
  assertMatch(extraProblem("resolve_review", { action: { dismiss: false } })!, /exactly one/);
  assertMatch(extraProblem("resolve_review", { action: { dismiss: true, create_new: true } })!, /exactly one/);
  assertMatch(
    extraProblem("bulk_update_transactions", { patch: { exclude_from_spend: true }, filter: {} })!,
    /whole ledger/,
  );
  assertMatch(
    extraProblem("bulk_update_transactions", { patch: { exclude_from_spend: true }, filter: { scope: "spending" } })!,
    /whole ledger/,
  );
  assertMatch(extraProblem("bulk_update_transactions", { patch: { exclude_from_spend: true } })!, /either/);
});

Deno.test("every tool is described the way clients need", () => {
  const walk = (s: Schema, at: string) => {
    if (s.type === "object") assertEquals(s.additionalProperties, false, at);
    if (s.pattern) new RegExp(s.pattern);
    if (s.pattern) assert(s.pattern.startsWith("^") && s.pattern.endsWith("$"), `${at}: anchor the pattern`);
    Object.entries(s.properties ?? {}).forEach(([k, v]) => walk(v, `${at}.${k}`));
    if (s.items) walk(s.items, `${at}[]`);
  };
  for (const t of TOOLS) {
    assertMatch(t.name, /^[a-z_]{3,60}$/);
    assert(t.description.length > 10);
    walk(t.input, t.name);
    assert(!t.destructive || t.input.required?.includes("confirm"), t.name);
  }
  assertEquals(JSON.stringify(TOOLS.map((t) => jsonSchema(t.input))).includes("nullable"), false);
  for (const name of TOOLS.filter((t) => /^(delete|remove|clear|close|cancel|bulk)_/.test(t.name)).map((t) => t.name)) {
    assert(TOOL_BY_NAME.get(name)!.destructive, `${name} must ask first`);
  }
});

// The cases pgTAP 88_mcp runs against private.mcp_mask_text: the two layers agree.
Deno.test("masking matches the database's", () => {
  const sql = read("supabase/tests/88_mcp.test.sql");
  const block = sql.slice(sql.indexOf("'mask: ' || t) from (values"), sql.indexOf(") x(t, w);"));
  const cases = [...block.matchAll(/\('([^']+)', '([^']+)'\)/g)];
  assert(cases.length >= 15);
  for (const [, input, want] of cases) assertEquals(maskText(input), want);
  assertEquals(
    maskJson({
      password: "p",
      ADCB_CID: "1",
      color_token: "c",
      n: [{ refresh_token: "x", storage_path: "y", first6: "9", ok: "9200112233445566" }],
    }),
    { color_token: "c", n: [{ ok: "•••• 5566" }] },
  );
});

Deno.test("a whole card number or IBAN is refused on the way in; codes, dates and amounts are not", () => {
  assert(carriesAccountNumber({ a: ["note 4242 4242 4242 4242"] })); // the well-known test card
  assert(carriesAccountNumber("AE070339000310001774411"));
  for (const sep of ["\t", "\n", "   ", ",", "|", "\u2009", "\u200b", " - "]) {
    assert(carriesAccountNumber(["4242", "4242", "4242", "4242"].join(sep)), JSON.stringify(sep));
  }
  for (
    const fine of ["2026-10-04", "1250.50", "txn_01mavk7bnfgnbef123456789sh", "order 1234567890123"]
  ) {
    assertEquals(carriesAccountNumber(fine), false, fine);
  }
});

Deno.test("long answers are cut to size, tokens never reach Sentry, and the notes say what matters", () => {
  const { text, cut } = fit({ total: 500, rows: Array.from({ length: 500 }, (_, i) => ({ i, t: "x".repeat(300) })) });
  assert(text.length <= 60_000 && cut > 0 && JSON.parse(text).total === 500);
  assertEquals(scrubString(`failed blma_${"a".repeat(64)} blmr_${"b".repeat(64)}`), "failed [Filtered] [Filtered]");
  const s = {
    app: "Claude",
    email: "a@example.com",
    ledger: "Home",
    role: "owner",
    can_write: false,
    connected_at: "",
    expires_at: "",
  };
  assertMatch(instructions(s), /read only/);
  assertMatch(instructions({ ...s, can_write: true }), /wait for a yes/);
  assertMatch(instructions(s), /not a bank/);
});

// Some assistants take the app's full name for a bank connector and refuse to connect (CLAUDE.md §15.5).
Deno.test("nothing an AI app reads calls this Bank Ledger", () => {
  for (const f of [...files("supabase/functions/mcp/", /\.ts$/), "docs/mcp.md"]) {
    const text = read(f).replace(/^\s*\/\/.*$/gm, "");
    assertEquals(/bank[\s_-]?ledger/i.exec(text)?.[0], undefined, f);
  }
});
