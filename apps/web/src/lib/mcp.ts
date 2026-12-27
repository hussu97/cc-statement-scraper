// Connecting an AI app (docs/mcp.md): the request that opens /oauth/authorize, and where the answer
// goes. Pure. The server checks everything again; this decides what the page can say and never sends
// anyone to an address the server hasn't accepted.

/** The connector address people paste into Claude or ChatGPT. */
export function mcpUrl(supabaseUrl: string | undefined): string {
  return `${(supabaseUrl ?? "http://127.0.0.1:54321").replace(/\/+$/, "")}/functions/v1/mcp`;
}

export interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  /** The app asked for changes (or named no scope, which asks for everything). */
  wantsWrite: boolean;
}

/** The authorization request in a query string, or null when it is missing something or asks for another server. */
export function parseAuthorizeRequest(query: string, resource: string): AuthorizeRequest | null {
  const p = new URLSearchParams(query);
  // A repeated parameter has two readings: refuse it (RFC 6749 §3.1).
  if (new Set(p.keys()).size !== [...p.keys()].length) return null;
  const one = (k: string) => p.get(k);
  const clientId = one("client_id") ?? "";
  const redirectUri = one("redirect_uri") ?? "";
  const codeChallenge = one("code_challenge") ?? "";
  const wanted = p.has("resource") ? (one("resource") ?? "").replace(/\/+$/, "") : resource;
  const state = p.has("state") ? one("state") : null;
  if (one("response_type") !== "code" || one("code_challenge_method") !== "S256") return null;
  if (!/^mcl_[0-9a-z]{26}$/.test(clientId) || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) return null;
  if (!URL.canParse(redirectUri) || redirectUri.length > 300 || wanted !== resource || (state?.length ?? 0) > 1000) return null;
  const scope = one("scope");
  return { clientId, redirectUri, codeChallenge, state, wantsWrite: !scope || scope.split(" ").includes("ledger:write") };
}

/** Back to the app with the outcome. `iss` lets it check who answered (RFC 9207). */
export function answerUrl(req: AuthorizeRequest, issuer: string, answer: { code: string } | { error: "access_denied" }): string {
  const u = new URL(req.redirectUri);
  for (const [k, v] of Object.entries(answer)) u.searchParams.set(k, v);
  if (req.state !== null) u.searchParams.set("state", req.state);
  u.searchParams.set("iss", issuer);
  return u.toString();
}

export function describeRedirect(uri: string): { host: string; local: boolean } {
  try {
    const u = new URL(uri);
    return { host: u.host, local: u.protocol === "http:" };
  } catch {
    return { host: "unknown", local: false };
  }
}

// The request rides through sign-in as one opaque value: safeRedirect (rightly) refuses a path with
// encoded slashes, and the router would re-type a `state` that looks like a number.
export function packRequest(query: string): string {
  return btoa(query.replace(/^\?/, "")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unpackRequest(packed: string | undefined): string {
  if (!packed || !/^[A-Za-z0-9_-]+$/.test(packed)) return "";
  try {
    return atob(packed.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return "";
  }
}

/** The address bar's query as the page was opened, before the router normalises it. */
export const openedWith = typeof window === "undefined" ? "" : window.location.search;

/** "update_budget" → "Update budget" */
export function toolLabel(tool: string): string {
  const s = tool.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
