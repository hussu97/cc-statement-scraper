import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { mcpUrl, type AuthorizeRequest } from "@/lib/mcp";
import { must } from "./api";
import { keys } from "./keys";

export const MCP_URL = mcpUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);

export interface AuthorizationDetails {
  client_name: string;
  enabled: boolean;
  can_write: boolean;
  recent_sign_in: boolean;
  ledgers: { profile_code: string; name: string; role: "owner" | "viewer" }[];
}

/** Who is asking, and what the signed-in person could give it. The server refuses an unknown app or address. */
export function useAuthorizationDetails(req: AuthorizeRequest | null, userId: string | null) {
  return useQuery({
    queryKey: ["mcp", "request", req?.clientId, req?.redirectUri, userId],
    enabled: !!req && !!userId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async () =>
      must(
        await supabase.rpc("mcp_authorization_details", { p_client_id: req!.clientId, p_redirect_uri: req!.redirectUri }),
      ) as unknown as AuthorizationDetails,
  });
}

/** Approve: resolves to the one-time code. Its result isn't kept in the cache. */
export function useAuthorize() {
  return useMutation({
    gcTime: 0,
    mutationFn: async (v: { req: AuthorizeRequest; profileCode: string; canWrite: boolean }) =>
      must(
        await supabase.rpc("mcp_authorize", {
          p_client_id: v.req.clientId,
          p_redirect_uri: v.req.redirectUri,
          p_code_challenge: v.req.codeChallenge,
          p_resource: MCP_URL,
          p_profile_code: v.profileCode,
          p_can_write: v.canWrite,
        }),
      ) as string,
  });
}

/** Sign this browser out, to sign in again before approving (or as someone else). */
export async function signOutHere(): Promise<void> {
  await supabase.auth.signOut({ scope: "local" });
}

export interface McpConnection {
  connection_code: string;
  client_name: string;
  ledger_name: string;
  can_write: boolean;
  created_at: string;
  last_used_at: string | null;
  expires_at: string;
  local: boolean;
}

export interface McpConnections {
  enabled: boolean;
  connections: McpConnection[];
  recent_changes: { call_code: string; tool: string; client_name: string; outcome: "started" | "ok" | "error"; at: string }[];
}

export function useMcpConnections() {
  return useQuery({
    queryKey: keys.mcp,
    queryFn: async () => must(await supabase.rpc("mcp_connections")) as unknown as McpConnections,
  });
}

export function useDisconnectMcp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => must(await supabase.rpc("mcp_disconnect", { p_connection_code: code })),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.mcp }),
  });
}
