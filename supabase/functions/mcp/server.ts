// Routing for the MCP function: which path is which, and who gets past the door.

import { bearerToken } from "../_shared/auth.ts";
import {
  authorize,
  isAccessToken,
  readCapped,
  register,
  reply,
  resourceMetadata,
  resourceUrl,
  revoke,
  serverMetadata,
  sha256Hex,
  token,
} from "./oauth.ts";
import { fail, handle, Unauthorized, VERSIONS } from "./protocol.ts";

const MAX_BODY = 100_000;
const BROWSER_ORIGINS =
  /^https:\/\/(claude\.ai|claude\.com|chatgpt\.com)$|^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

function challenge(invalid: boolean): Response {
  const meta = `resource_metadata="${resourceUrl()}/.well-known/oauth-protected-resource"`;
  return reply(fail(null, -32001, "Unauthorized: connect Ledger from your AI app's connector settings"), 401, {
    "www-authenticate": `Bearer ${invalid ? 'error="invalid_token", ' : ""}${meta}, scope="ledger:read ledger:write"`,
  });
}

/** The path after the function's own name, whether or not the gateway kept its prefix. */
export function route(pathname: string): string {
  return pathname.replace(/^\/(functions\/v1\/)?mcp(?=\/|$)/, "").replace(/\/+$/, "") || "/";
}

export async function handler(req: Request): Promise<Response> {
  const path = route(new URL(req.url).pathname);
  const document = {
    "/.well-known/oauth-protected-resource": resourceMetadata,
    "/.well-known/oauth-authorization-server": serverMetadata,
    "/.well-known/openid-configuration": serverMetadata,
    "/oauth/jwks": () => ({ keys: [] }),
  }[path];
  if (document) {
    return req.method === "GET" ? reply(document()) : reply({ error: "method_not_allowed" }, 405, { allow: "GET" });
  }
  if (path === "/oauth/authorize") {
    return req.method === "GET" ? authorize(req) : reply({ error: "method_not_allowed" }, 405, { allow: "GET" });
  }
  const oauth = { "/oauth/register": register, "/oauth/token": token, "/oauth/revoke": revoke }[path];
  if (oauth) {
    return req.method === "POST" ? await oauth(req) : reply({ error: "method_not_allowed" }, 405, { allow: "POST" });
  }
  if (path !== "/") return reply({ error: "not_found" }, 404);

  const origin = req.headers.get("origin");
  if (origin && /^https?:/.test(origin) && !BROWSER_ORIGINS.test(origin)) {
    return reply(fail(null, -32000, "Origin not allowed"), 403);
  }
  const bearer = bearerToken(req);
  if (!bearer || !isAccessToken(bearer)) return challenge(!!bearer);
  if (req.method !== "POST") {
    return reply(fail(null, -32000, "Use POST: this server keeps no stream"), 405, { allow: "POST" });
  }
  const version = req.headers.get("mcp-protocol-version");
  if (version && !VERSIONS.includes(version)) {
    return reply(fail(null, -32000, `Unsupported MCP-Protocol-Version. Use one of ${VERSIONS.join(", ")}`), 400);
  }

  const text = await readCapped(req, MAX_BODY);
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    return reply(fail(null, -32700, "Parse error"), 400);
  }
  try {
    const out = await handle(await sha256Hex(bearer), message);
    return out === null ? reply(null, 202) : reply(out);
  } catch (e) {
    if (e instanceof Unauthorized) return challenge(true);
    throw e;
  }
}
