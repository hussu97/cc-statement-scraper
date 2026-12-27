-- MCP: Muse (Meta's assistant) may connect. Its sign-in answers at one fixed path on Meta's agent host,
-- which forwards to the same path on Muse's own site; both hosts' certificates are Meta's. Exact
-- addresses only, as for the others (docs/mcp.md).
create or replace function private.mcp_redirect_allowed(p_uri text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_uri ~ '^https://(claude\.ai|claude\.com)/api/mcp/auth_callback$'
    or p_uri ~ '^https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,64})$'
    or p_uri in ('https://agent.meta.ai/api/hatch/oauth/callback', 'https://muse.ai/api/hatch/oauth/callback')
    or p_uri ~ '^http://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]{1,5})?(/[A-Za-z0-9._~/-]{0,100})?$', false)
$$;
