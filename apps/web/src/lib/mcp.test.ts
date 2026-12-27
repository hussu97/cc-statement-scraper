import { describe, expect, it } from "vitest";
import { answerUrl, describeRedirect, mcpUrl, packRequest, parseAuthorizeRequest, toolLabel, unpackRequest } from "./mcp";
import { safeRedirect } from "./redirect";

const RESOURCE = "https://ref.example.co/functions/v1/mcp";
const good = {
  response_type: "code",
  client_id: `mcl_${"a".repeat(26)}`,
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  code_challenge: "c".repeat(43),
  code_challenge_method: "S256",
  state: "007",
  scope: "ledger:read ledger:write",
  resource: RESOURCE,
};
const q = (patch: Record<string, string | undefined> = {}) => {
  const all = Object.entries({ ...good, ...patch }).filter((e): e is [string, string] => e[1] !== undefined);
  return new URLSearchParams(all).toString();
};

describe("parseAuthorizeRequest", () => {
  it("reads a complete request", () => {
    expect(parseAuthorizeRequest(q(), RESOURCE)).toEqual({
      clientId: good.client_id,
      redirectUri: good.redirect_uri,
      codeChallenge: good.code_challenge,
      state: "007",
      wantsWrite: true,
    });
    expect(parseAuthorizeRequest(q({ scope: "ledger:read" }), RESOURCE)?.wantsWrite).toBe(false);
    expect(parseAuthorizeRequest(q({ scope: undefined, resource: `${RESOURCE}/`, state: undefined }), RESOURCE)).toMatchObject({ wantsWrite: true, state: null });
  });

  it.each([
    ["no PKCE", { code_challenge: undefined }],
    ["plain PKCE", { code_challenge_method: "plain" }],
    ["a token response", { response_type: "token" }],
    ["another server's token", { resource: "https://evil.example.com/mcp" }],
    ["a made-up client", { client_id: "x" }],
    ["no redirect", { redirect_uri: undefined }],
  ])("refuses %s", (_, patch) => expect(parseAuthorizeRequest(q(patch), RESOURCE)).toBeNull());

  it("refuses a repeated parameter", () => {
    expect(parseAuthorizeRequest(`${q()}&redirect_uri=https://evil.example.com`, RESOURCE)).toBeNull();
    expect(parseAuthorizeRequest(`${q({ scope: "ledger:read" })}&scope=ledger:read`, RESOURCE)).toBeNull();
  });

  it("refuses an address a browser can't open", () => {
    expect(parseAuthorizeRequest(q({ redirect_uri: "http://localhost:99999/cb" }), RESOURCE)).toBeNull();
  });
});

describe("the way back", () => {
  const req = parseAuthorizeRequest(q(), RESOURCE)!;
  it("carries the code, the state untouched, and who answered", () => {
    const u = new URL(answerUrl(req, "https://ledger.example.app", { code: "blmc_1" }));
    expect(u.origin + u.pathname).toBe(good.redirect_uri);
    expect(Object.fromEntries(u.searchParams)).toEqual({ code: "blmc_1", state: "007", iss: "https://ledger.example.app" });
    expect(new URL(answerUrl(req, "https://ledger.example.app", { error: "access_denied" })).searchParams.get("error")).toBe("access_denied");
  });

  it("survives sign-in as a safe redirect", () => {
    const path = `/oauth/authorize?r=${packRequest(`?${q({ state: "=".repeat(1000) })}`)}`;
    expect(safeRedirect(path)).toBe(path);
    expect(parseAuthorizeRequest(unpackRequest(path.split("r=")[1]), RESOURCE)?.state).toBe("=".repeat(1000));
    expect(unpackRequest("%%%")).toBe("");
    expect(unpackRequest(undefined)).toBe("");
  });
});

it("labels", () => {
  expect(describeRedirect("http://localhost:51234/callback")).toEqual({ host: "localhost:51234", local: true });
  expect(describeRedirect(good.redirect_uri)).toEqual({ host: "claude.ai", local: false });
  expect(mcpUrl("https://ref.example.co/")).toBe(RESOURCE);
  expect(toolLabel("update_budget")).toBe("Update budget");
});
