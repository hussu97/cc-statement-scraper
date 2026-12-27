// The MCP server's OAuth 2.1 half (docs/mcp.md): metadata, client registration,
// the token endpoint and revocation. The consent page is the web app's /oauth/authorize, which
// issues the code itself (public.mcp_authorize) as the signed-in person.
//
// Tokens are random and opaque; only their SHA-256 reaches the database, so nothing here or there
// can print one after it has been handed over.

import { serviceClient, supabaseUrl } from "../_shared/supabase.ts";
import { HttpError, pgErrorToHttp } from "../_shared/http.ts";

export const ACCESS_PREFIX = "blma_";
export const REFRESH_PREFIX = "blmr_";
const ACCESS_RE = /^blma_[0-9a-f]{64}$/;
const REFRESH_RE = /^blmr_[0-9a-f]{64}$/;
const CODE_RE = /^blmc_[0-9a-f]{64}$/;
export const SCOPES = ["ledger:read", "ledger:write"];

/** This server's public address: the OAuth resource, and what every token is bound to. */
export function resourceUrl(): string {
  return `${supabaseUrl().replace(/\/+$/, "")}/functions/v1/mcp`;
}

/** The web app's origin, where the approval page lives. */
export function webOrigin(): string {
  const first = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).find(Boolean);
  return (first ?? "http://127.0.0.1:5173").replace(/\/+$/, "");
}

export function resourceMetadata(): Record<string, unknown> {
  return {
    resource: resourceUrl(),
    resource_name: "Ledger",
    authorization_servers: [resourceUrl()],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
  };
}

/**
 * This function is its own issuer. Clients find this at `<issuer>/.well-known/openid-configuration`, the
 * address MCP requires them to try for an issuer with a path. It is not on the web app's host because
 * Vercel's bot rules refuse AI companies' servers there (403 to `Claude-User`); only the person's own
 * browser goes to the web app. No OpenID Connect is offered: the last three fields are what that
 * document's schema demands, and there are no signing keys.
 */
export function serverMetadata(): Record<string, unknown> {
  const mcp = resourceUrl();
  return {
    issuer: mcp,
    authorization_endpoint: `${mcp}/oauth/authorize`,
    token_endpoint: `${mcp}/oauth/token`,
    registration_endpoint: `${mcp}/oauth/register`,
    revocation_endpoint: `${mcp}/oauth/revoke`,
    scopes_supported: SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
    jwks_uri: `${mcp}/oauth/jwks`,
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
  };
}

/**
 * Sends the person's browser on to the approval page, request and all. Some apps (Muse) refuse a server whose
 * sign-in starts on another domain than its tokens. The destination is fixed; the page and the database check
 * the request, so nothing is decided here.
 */
export function authorize(req: Request): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location: `${webOrigin()}/oauth/authorize${new URL(req.url).search}`,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

const NO_STORE = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function reply(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...NO_STORE, ...extra } });
}

const refuse = (error: string, description: string, status = 400) =>
  reply({ error, error_description: description }, status);

export async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** PKCE S256: base64url(sha256(verifier)). */
export async function pkceChallenge(verifier: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function newToken(prefix: string): string {
  return prefix +
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await serviceClient().rpc(name, args);
  if (error) throw pgErrorToHttp(error, "database error");
  return data as T;
}

export const isAccessToken = (t: string) => ACCESS_RE.test(t);

const MAX_BODY = 20_000;

/** The body as text, giving up as soon as it passes `max` bytes instead of holding all of it. */
export async function readCapped(req: Request, max = MAX_BODY): Promise<string> {
  const tooLarge = () => new HttpError(413, "PAYLOAD_TOO_LARGE", "request body too large");
  if (Number(req.headers.get("content-length") ?? 0) > max) throw tooLarge();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of req.body ?? []) {
    size += chunk.byteLength;
    if (size > max) throw tooLarge();
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** RFC 7591. Open, as MCP needs, but the database only takes the redirect addresses on its list. */
export async function register(req: Request): Promise<Response> {
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(await readCapped(req));
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    return refuse("invalid_client_metadata", "The body must be a JSON object.");
  }
  const uris = b.redirect_uris;
  if (
    !Array.isArray(uris) || uris.length < 1 || uris.length > 5 ||
    uris.some((u) => typeof u !== "string" || u.length > 300)
  ) {
    return refuse("invalid_redirect_uri", "Give one to five redirect_uris.");
  }
  // Whatever way of authenticating it asks for, the answer below says `none`: there is no client secret
  // here, and PKCE does that job (RFC 7591 §3.2.1 lets the server decide).
  const name = typeof b.client_name === "string" ? b.client_name.slice(0, 200) : "";
  if ([name, ...uris].some((x) => x.includes("\0"))) {
    return refuse("invalid_client_metadata", "That contains an unusable character.");
  }
  const r = await rpc<Record<string, string>>("mcp_register_client", {
    p_client_name: name,
    p_redirect_uris: uris,
  });
  if (r.error === "temporarily_unavailable") {
    return refuse(r.error, "Too many apps registered just now. Try again later.", 429);
  }
  if (r.error) {
    // Which app was turned away, so it can be added on purpose (private.mcp_redirect_allowed). Hosts only.
    const hosts = uris.map((u: string) => URL.canParse(u) ? new URL(u).host.slice(0, 100) : "unreadable");
    console.warn(`mcp: refused to register an app that answers at ${JSON.stringify(hosts)}`);
    return refuse(r.error, "That app's address is not on the list this server connects to.");
  }
  return reply({
    client_id: r.client_id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: r.client_name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }, 201);
}

/** RFC 6749 §3.2: parameters must not repeat, so a proxy and this server can't read two values. */
async function form(req: Request): Promise<URLSearchParams | null> {
  if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers.get("content-type") ?? "")) return null;
  const p = new URLSearchParams(await readCapped(req));
  return new Set(p.keys()).size === [...p.keys()].length ? p : null;
}

function sameResource(p: URLSearchParams): boolean {
  const r = p.get("resource");
  return r === null || r.replace(/\/+$/, "") === resourceUrl();
}

export async function token(req: Request): Promise<Response> {
  const p = await form(req);
  if (!p) return refuse("invalid_request", "Send each parameter once, form-encoded.");
  if (!sameResource(p)) return refuse("invalid_target", "That resource is not this server.");
  const access = newToken(ACCESS_PREFIX);
  const refresh = newToken(REFRESH_PREFIX);
  const clientId = p.get("client_id") ?? "";
  const redirectUri = p.get("redirect_uri") ?? "";
  if (!/^mcl_[0-9a-z]{26}$/.test(clientId)) return refuse("invalid_client", "Register first.", 401);
  if (redirectUri.length > 300 || redirectUri.includes("\0")) {
    return refuse("invalid_grant", "The redirect_uri does not match.");
  }
  let r: { error?: string; expires_in?: number; can_write?: boolean };

  if (p.get("grant_type") === "authorization_code") {
    const code = p.get("code") ?? "";
    const verifier = p.get("code_verifier") ?? "";
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
      return refuse("invalid_request", "A PKCE code_verifier is required.");
    }
    if (!CODE_RE.test(code)) return refuse("invalid_grant", "The code is not valid.");
    r = await rpc("mcp_exchange_code", {
      p_code_hash: await sha256Hex(code),
      p_client_id: clientId,
      p_redirect_uri: redirectUri,
      p_code_challenge: await pkceChallenge(verifier),
      p_resource: resourceUrl(),
      p_access_hash: await sha256Hex(access),
      p_refresh_hash: await sha256Hex(refresh),
    });
  } else if (p.get("grant_type") === "refresh_token") {
    const old = p.get("refresh_token") ?? "";
    if (!REFRESH_RE.test(old)) return refuse("invalid_grant", "The refresh token is not valid.");
    r = await rpc("mcp_refresh", {
      p_refresh_hash: await sha256Hex(old),
      p_client_id: clientId,
      p_resource: resourceUrl(),
      p_new_access_hash: await sha256Hex(access),
      p_new_refresh_hash: await sha256Hex(refresh),
    });
  } else {
    return refuse("unsupported_grant_type", "Use authorization_code or refresh_token.");
  }
  if (r.error) return refuse(r.error, "This sign-in is no longer valid. Connect again.");
  return reply({
    access_token: access,
    token_type: "Bearer",
    expires_in: r.expires_in,
    refresh_token: refresh,
    scope: r.can_write ? SCOPES.join(" ") : SCOPES[0],
  });
}

/** RFC 7009: always 200, so it can't be used to test tokens. */
export async function revoke(req: Request): Promise<Response> {
  const p = await form(req);
  const t = p?.get("token") ?? "";
  if (!p || !t) return refuse("invalid_request", "Send the token, form-encoded.");
  if (ACCESS_RE.test(t) || REFRESH_RE.test(t)) await rpc("mcp_revoke_token", { p_token_hash: await sha256Hex(t) });
  return reply({}, 200);
}
