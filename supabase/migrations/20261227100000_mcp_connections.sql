-- MCP server, part 1: who may connect an AI app, what a connection is, and the ledger it is pinned to.
-- (Part 2, 20261227100100_mcp_operations.sql, holds the operations.) Design: docs/mcp.md.
--
-- The `mcp` Edge Function is its own OAuth 2.1 server. An access token is an opaque random string
-- that means nothing to PostgREST, Auth, Storage or Realtime: it only works on the MCP endpoint, and
-- only through public.mcp_call(), which can run nothing but the listed operations.
--   * Only a user in private.mcp_users can connect. Everyone else is refused.
--   * A connection acts as ONE person on ONE ledger, read only unless they ticked "Allow changes".
--   * While an operation runs, the request's claims carry mcp_profile / mcp_write, and the functions every
--     policy and RPC is built on (authz.*, private.assert_member) narrow to them. A super admin's view of
--     other ledgers never passes through an app.
--   * Only SHA-256 hashes of codes and tokens are stored.

-- ── who may connect ─────────────────────────────────────────────────────────
create table private.mcp_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  can_write boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table private.mcp_users is
  'People allowed to connect an AI app over MCP. No row (or enabled = false) means refused. Changed only with private.set_mcp_user().';

create table private.mcp_clients (
  client_id text primary key default public.gen_code('mcl') check (client_id ~ '^mcl_[0-9a-z]{26}$'),
  client_name text not null check (length(client_name) between 1 and 80),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 5),
  created_at timestamptz not null default now()
);
comment on table private.mcp_clients is 'OAuth clients that registered themselves (RFC 7591). The name is self-declared: shown, never trusted.';

create table private.mcp_connections (
  connection_code text primary key default public.gen_code('mcn') check (connection_code ~ '^mcn_[0-9a-z]{26}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_code text not null references public.profiles(profile_code) on delete cascade,
  client_id text not null references private.mcp_clients(client_id),
  client_name text not null,
  redirect_uri text not null,
  resource text,
  can_write boolean not null default false,
  credential_stamp text not null,          -- hash of the person's email + password hash at approval
  access_hash text unique check (access_hash ~ '^[0-9a-f]{64}$'),
  access_expires_at timestamptz,
  refresh_hash text unique check (refresh_hash ~ '^[0-9a-f]{64}$'),
  refresh_expires_at timestamptz,
  expires_at timestamptz not null default now() + interval '90 days',  -- then the person approves again
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text
);
create index mcp_connections_user_idx on private.mcp_connections (user_id, created_at desc);
create index mcp_connections_profile_idx on private.mcp_connections (profile_code);
create index mcp_connections_client_idx on private.mcp_connections (client_id);

create table private.mcp_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_code text not null references public.profiles(profile_code) on delete cascade,
  client_id text not null references private.mcp_clients(client_id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  resource text,
  can_write boolean not null,
  credential_stamp text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 minutes',
  connection_code text references private.mcp_connections(connection_code) on delete cascade
);
create index mcp_codes_user_idx on private.mcp_codes (user_id);
create index mcp_codes_profile_idx on private.mcp_codes (profile_code);
create index mcp_codes_client_idx on private.mcp_codes (client_id);
create index mcp_codes_connection_idx on private.mcp_codes (connection_code);

create table private.mcp_spent_tokens (
  refresh_hash text primary key,
  connection_code text not null references private.mcp_connections(connection_code) on delete cascade,
  spent_at timestamptz not null default now()
);
create index mcp_spent_tokens_connection_idx on private.mcp_spent_tokens (connection_code);

create table private.mcp_calls (
  call_code text primary key default public.gen_code('mca') check (call_code ~ '^mca_[0-9a-z]{26}$'),
  connection_code text not null references private.mcp_connections(connection_code) on delete cascade,
  tool text not null,
  is_write boolean not null,
  args jsonb,                              -- masked, writes only
  idempotency_key text check (length(idempotency_key) between 8 and 80),
  outcome text not null default 'started' check (outcome in ('started', 'ok', 'error')),
  error_code text,
  at timestamptz not null default clock_timestamp(),
  duration_ms integer
);
create index mcp_calls_connection_idx on private.mcp_calls (connection_code, at desc);
create unique index mcp_calls_idempotency_uq on private.mcp_calls (connection_code, idempotency_key)
  where idempotency_key is not null;
comment on table private.mcp_calls is 'Every operation an AI app ran: tool, outcome, time; masked arguments for changes only. Shown in Settings → Connected apps.';

alter table private.mcp_users enable row level security;
alter table private.mcp_clients enable row level security;
alter table private.mcp_connections enable row level security;
alter table private.mcp_codes enable row level security;
alter table private.mcp_spent_tokens enable row level security;
alter table private.mcp_calls enable row level security;
revoke all on private.mcp_users, private.mcp_clients, private.mcp_connections, private.mcp_codes,
              private.mcp_spent_tokens, private.mcp_calls from public, anon, authenticated, service_role;

-- The people who own a real ledger today. The App Review demo account is not one of them (its password
-- is shared with a reviewer), and a new member is added on purpose with private.set_mcp_user().
insert into private.mcp_users (user_id)
select distinct m.user_id
from public.profile_members m
join public.profiles p on p.profile_code = m.profile_code
where m.role = 'owner' and p.archived_at is null and p.key <> 'app-review'
on conflict (user_id) do nothing;

-- ── this request's connection, if it is one ─────────────────────────────────
-- Set only by public.mcp_call() for the length of one operation. A signed-in person's token can't carry
-- these claims: Supabase Auth signs it, and puts custom data under app_metadata / user_metadata.
create or replace function private.mcp_claim(p_key text)
returns text
language sql
stable
set search_path = ''
as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> p_key $$;

create or replace function authz.is_super_admin()
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select private.mcp_claim('mcp_connection') is null and exists (
    select 1 from auth.users u
    join private.super_admins s on s.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  )
$$;

create or replace function authz.my_profile_codes()
returns text[]
language sql
stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(p.profile_code), '{}'::text[])
  from public.profiles p
  where p.archived_at is null
    and ((select private.mcp_claim('mcp_connection')) is null
         or p.profile_code = (select private.mcp_claim('mcp_profile')))
    and ((select authz.is_super_admin())
         or exists (select 1 from public.profile_members m
                    where m.profile_code = p.profile_code and m.user_id = (select auth.uid())))
$$;

create or replace function authz.my_owned_profile_codes()
returns text[]
language sql
stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.profile_code), '{}'::text[])
  from public.profile_members m
  join public.profiles p on p.profile_code = m.profile_code and p.archived_at is null
  where m.user_id = (select auth.uid()) and m.role = 'owner'
    and ((select private.mcp_claim('mcp_connection')) is null
         or (m.profile_code = (select private.mcp_claim('mcp_profile'))
             and (select private.mcp_claim('mcp_write')) = 'true'))
$$;

create or replace function private.assert_member(p_profile_code text, p_need_owner boolean default false)
returns void
language plpgsql
stable security definer
set search_path = ''
as $$
begin
  if private.caller_role() in ('service_role', 'none') then
    return;
  end if;
  -- An AI app's connection: its own ledger only, and changes only when the person allowed them.
  if private.mcp_claim('mcp_connection') is not null then
    if p_profile_code is distinct from private.mcp_claim('mcp_profile') then
      raise exception 'this connection is for another ledger' using errcode = '42501';
    end if;
    if p_need_owner and private.mcp_claim('mcp_write') is distinct from 'true' then
      raise exception 'this connection is read only' using errcode = '42501';
    end if;
  end if;
  if not exists (select 1 from public.profiles p where p.profile_code = p_profile_code and p.archived_at is null)
     or not (
       exists (select 1 from public.profile_members m
               where m.profile_code = p_profile_code
                 and m.user_id = (select auth.uid())
                 and (not p_need_owner or m.role = 'owner'))
       or (not p_need_owner and authz.is_super_admin())
     ) then
    raise exception 'not a % of profile %', case when p_need_owner then 'owner' else 'member' end, p_profile_code
      using errcode = '42501';
  end if;
end;
$$;

-- ── small helpers ───────────────────────────────────────────────────────────
-- Where an authorization code may be sent. A fixed list, not "any https address": with open client
-- registration, an unknown address is how a look-alike app would steal a code.
create or replace function private.mcp_redirect_allowed(p_uri text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_uri ~ '^https://(claude\.ai|claude\.com)/api/mcp/auth_callback$'
    or p_uri ~ '^https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,64})$'
    or p_uri ~ '^http://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]{1,5})?(/[A-Za-z0-9._~/-]{0,100})?$', false)
$$;

-- A registered address matches exactly; a program on this computer may use any port (RFC 8252 §7.3).
create or replace function private.mcp_redirect_matches(p_registered text[], p_uri text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select private.mcp_redirect_allowed(p_uri) and exists (
    select 1 from unnest(p_registered) r
    where r = p_uri
       or (r ~ '^http://' and p_uri ~ '^http://'
           and regexp_replace(r, '^(http://(?:\[::1\]|[^:/]+)):[0-9]+', '\1')
             = regexp_replace(p_uri, '^(http://(?:\[::1\]|[^:/]+)):[0-9]+', '\1')))
$$;

-- Changes when the person's email or password does, which ends their connections.
create or replace function private.mcp_credential_stamp(p_user_id uuid)
returns text
language sql
stable security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(lower(u.email), '') || '|' || coalesce(u.encrypted_password, ''), 'UTF8')), 'hex')
  from auth.users u where u.id = p_user_id
$$;

create or replace function private.mcp_end_connection(p_connection_code text, p_reason text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.mcp_connections
  set revoked_at = now(), revoke_reason = p_reason, access_hash = null, refresh_hash = null
  where connection_code = p_connection_code and revoked_at is null
$$;

-- Why a connection can no longer be used, or null when it is good.
create or replace function private.mcp_connection_problem(c private.mcp_connections)
returns text
language sql
stable security definer
set search_path = ''
as $$
  select case
    when c.revoked_at is not null then 'revoked'
    when c.expires_at <= now() then 'expired'
    when not exists (select 1 from auth.users u where u.id = c.user_id and u.deleted_at is null
                       and (u.banned_until is null or u.banned_until <= now())) then 'account_disabled'
    when not exists (select 1 from private.mcp_users x where x.user_id = c.user_id and x.enabled) then 'mcp_disabled'
    when private.mcp_credential_stamp(c.user_id) is distinct from c.credential_stamp then 'credentials_changed'
    when not exists (select 1 from public.profile_members m
                     join public.profiles p on p.profile_code = m.profile_code and p.archived_at is null
                     where m.profile_code = c.profile_code and m.user_id = c.user_id) then 'not_a_member'
  end
$$;

-- May this connection change things right now? What was approved, and still allowed, and still an owner.
create or replace function private.mcp_can_write(c private.mcp_connections)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select c.can_write
     and exists (select 1 from private.mcp_users x where x.user_id = c.user_id and x.enabled and x.can_write)
     and exists (select 1 from public.profile_members m
                 where m.profile_code = c.profile_code and m.user_id = c.user_id and m.role = 'owner')
$$;

-- Turn MCP on or off for a person (run by hand by an administrator; see docs/mcp.md).
create or replace function private.set_mcp_user(p_email text, p_enabled boolean, p_can_write boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  perform private.assert_service_role();
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email));
  if not found then
    raise exception 'no account for that email' using errcode = 'P0002';
  end if;
  insert into private.mcp_users (user_id, enabled, can_write) values (v_user, p_enabled, p_can_write)
  on conflict (user_id) do update set enabled = excluded.enabled, can_write = excluded.can_write, updated_at = now();
  if not p_enabled then
    perform private.mcp_end_connection(connection_code, 'mcp_disabled')
    from private.mcp_connections where user_id = v_user and revoked_at is null;
  end if;
end;
$$;

-- ── the OAuth endpoints (Edge Function only) ────────────────────────────────
create or replace function public.mcp_register_client(p_client_name text, p_redirect_uris text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
  v_name text := left(btrim(regexp_replace(coalesce(p_client_name, ''), '[^[:alnum:][:space:]._()&+-]', '', 'g')), 80);
begin
  perform private.assert_service_role();
  if coalesce(cardinality(p_redirect_uris), 0) not between 1 and 5
     or exists (select 1 from unnest(p_redirect_uris) u where not private.mcp_redirect_allowed(u)) then
    return jsonb_build_object('error', 'invalid_redirect_uri');
  end if;
  perform pg_advisory_xact_lock(hashtext('mcp_register_client'));
  -- Claude and ChatGPT register with the same name and address every time: give them the same id, so
  -- someone filling the hourly limit below can't keep them out. (A client id is public, and proves nothing.)
  if p_redirect_uris[1] ~ '^https://' then
    select client_id into v_id from private.mcp_clients
    where client_name = coalesce(nullif(v_name, ''), 'AI app') and redirect_uris = p_redirect_uris
    order by created_at limit 1;
    if found then
      return jsonb_build_object('client_id', v_id, 'client_name', coalesce(nullif(v_name, ''), 'AI app'));
    end if;
  end if;
  if (select count(*) from private.mcp_clients where created_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('error', 'temporarily_unavailable');
  end if;
  insert into private.mcp_clients (client_name, redirect_uris)
  values (coalesce(nullif(v_name, ''), 'AI app'), p_redirect_uris)
  returning client_id into v_id;
  return jsonb_build_object('client_id', v_id, 'client_name', coalesce(nullif(v_name, ''), 'AI app'));
end;
$$;

-- Refusals are returned, not raised: a replayed code or token also ends the connection, and raising
-- would roll that back.
create or replace function public.mcp_exchange_code(
  p_code_hash text, p_client_id text, p_redirect_uri text, p_code_challenge text, p_resource text,
  p_access_hash text, p_refresh_hash text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  k private.mcp_codes%rowtype;
  c private.mcp_connections%rowtype;
begin
  perform private.assert_service_role();
  select * into k from private.mcp_codes where code_hash = p_code_hash for update;
  if not found then
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if k.connection_code is not null then
    perform private.mcp_end_connection(k.connection_code, 'code_replayed');
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if k.expires_at <= now() or k.client_id is distinct from p_client_id
     or k.redirect_uri is distinct from p_redirect_uri or k.code_challenge is distinct from p_code_challenge then
    -- A wrong attempt spends the code: nobody gets to guess twice.
    delete from private.mcp_codes where code_hash = p_code_hash;
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if k.resource is distinct from p_resource then
    return jsonb_build_object('error', 'invalid_target');
  end if;
  insert into private.mcp_connections (user_id, profile_code, client_id, client_name, redirect_uri, resource, can_write,
                                       credential_stamp, access_hash, access_expires_at, refresh_hash, refresh_expires_at)
  select k.user_id, k.profile_code, k.client_id, cl.client_name, k.redirect_uri, k.resource, k.can_write,
         k.credential_stamp, p_access_hash, now() + interval '1 hour', p_refresh_hash, now() + interval '30 days'
  from private.mcp_clients cl where cl.client_id = k.client_id
  returning * into c;
  update private.mcp_codes set connection_code = c.connection_code where code_hash = p_code_hash;
  if private.mcp_connection_problem(c) is not null then
    perform private.mcp_end_connection(c.connection_code, private.mcp_connection_problem(c));
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  -- Approving the same app again replaces its earlier connection.
  perform private.mcp_end_connection(o.connection_code, 'replaced')
  from private.mcp_connections o
  where o.user_id = c.user_id and o.client_id = c.client_id and o.revoked_at is null
    and o.connection_code <> c.connection_code;
  return jsonb_build_object('expires_in', 3600, 'can_write', c.can_write);
end;
$$;

create or replace function public.mcp_refresh(
  p_refresh_hash text, p_client_id text, p_resource text, p_new_access_hash text, p_new_refresh_hash text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.mcp_connections%rowtype;
  s private.mcp_spent_tokens%rowtype;
  v_problem text;
begin
  perform private.assert_service_role();
  select * into c from private.mcp_connections where refresh_hash = p_refresh_hash for update;
  if not found then
    -- A token already spent: someone has a copy. End the connection for everyone holding it. Within
    -- 30 seconds it is only two refreshes that crossed, so refuse and leave it.
    select * into s from private.mcp_spent_tokens where refresh_hash = p_refresh_hash;
    if found and s.spent_at < now() - interval '30 seconds' then
      perform private.mcp_end_connection(s.connection_code, 'refresh_token_replayed');
    end if;
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if c.client_id is distinct from p_client_id then
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if p_resource is not null and c.resource is distinct from p_resource then
    return jsonb_build_object('error', 'invalid_target');
  end if;
  v_problem := coalesce(private.mcp_connection_problem(c), case when c.refresh_expires_at <= now() then 'unused' end);
  if v_problem is not null then
    perform private.mcp_end_connection(c.connection_code, v_problem);
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  insert into private.mcp_spent_tokens (refresh_hash, connection_code) values (p_refresh_hash, c.connection_code);
  update private.mcp_connections
  set access_hash = p_new_access_hash, access_expires_at = least(now() + interval '1 hour', expires_at),
      refresh_hash = p_new_refresh_hash, refresh_expires_at = least(now() + interval '30 days', expires_at)
  where connection_code = c.connection_code;
  return jsonb_build_object(
    'expires_in', greatest(1, floor(extract(epoch from least(interval '1 hour', c.expires_at - now()))))::int,
    'can_write', c.can_write);
end;
$$;

-- RFC 7009: either token ends the whole connection. Says nothing about whether it existed.
create or replace function public.mcp_revoke_token(p_token_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_service_role();
  perform private.mcp_end_connection(connection_code, 'disconnected_by_app')
  from private.mcp_connections where access_hash = p_token_hash or refresh_hash = p_token_hash;
end;
$$;

-- The live connection behind an access token, or null. Ends one that can never work again.
create or replace function private.mcp_resolve(p_access_hash text, p_resource text)
returns private.mcp_connections
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.mcp_connections%rowtype;
  v_problem text;
begin
  select * into c from private.mcp_connections where access_hash = p_access_hash;
  if not found or c.access_expires_at <= now() or c.resource is distinct from p_resource then
    return null;
  end if;
  v_problem := private.mcp_connection_problem(c);
  if v_problem is not null then
    perform private.mcp_end_connection(c.connection_code, v_problem);
    return null;
  end if;
  c.can_write := private.mcp_can_write(c);
  if c.last_used_at is null or c.last_used_at < now() - interval '1 minute' then
    update private.mcp_connections set last_used_at = now()
    where connection_code = (select x.connection_code from private.mcp_connections x
                             where x.connection_code = c.connection_code for update skip locked);
  end if;
  return c;
end;
$$;

-- ── approving and disconnecting (a signed-in person, in the web app) ────────
-- Seconds since this session last proved who it is (code or passkey); a token refresh doesn't count.
create or replace function private.mcp_sign_in_age()
returns numeric
language sql
stable
set search_path = ''
as $$
  select extract(epoch from now()) - max((a->>'timestamp')::numeric)
  from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr') = 'array' then auth.jwt()->'amr' else '[]' end) a
  where jsonb_typeof(a) = 'object' and a->>'timestamp' ~ '^[0-9]+$'
$$;

create or replace function private.assert_person()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if private.caller_role() <> 'authenticated' or (select auth.uid()) is null
     or private.mcp_claim('mcp_connection') is not null then
    raise exception 'sign in to Bank Ledger first' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

create or replace function public.mcp_authorization_details(p_client_id text, p_redirect_uri text)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_user uuid := private.assert_person();
  v_client private.mcp_clients%rowtype;
begin
  select * into v_client from private.mcp_clients where client_id = p_client_id;
  if not found or not private.mcp_redirect_matches(v_client.redirect_uris, p_redirect_uri) then
    raise exception 'This connection request is not valid. Start again from your AI app.' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'client_name', v_client.client_name,
    'enabled', exists (select 1 from private.mcp_users where user_id = v_user and enabled),
    'can_write', exists (select 1 from private.mcp_users where user_id = v_user and enabled and can_write),
    'recent_sign_in', coalesce(private.mcp_sign_in_age() <= 600, false),
    'ledgers', coalesce((select jsonb_agg(jsonb_build_object('profile_code', p.profile_code, 'name', p.name, 'role', m.role)
                                          order by p.name)
                         from public.profile_members m
                         join public.profiles p on p.profile_code = m.profile_code and p.archived_at is null
                         where m.user_id = v_user), '[]'::jsonb));
end;
$$;

-- The person said yes: a one-time code, good for two minutes, tied to this app, address and PKCE challenge.
create or replace function public.mcp_authorize(
  p_client_id text, p_redirect_uri text, p_code_challenge text, p_resource text, p_profile_code text, p_can_write boolean
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.assert_person();
  v_details jsonb := public.mcp_authorization_details(p_client_id, p_redirect_uri);
  v_role text;
  v_code text := 'blmc_' || encode(extensions.gen_random_bytes(32), 'hex');
begin
  if not (v_details->>'enabled')::boolean then
    raise exception 'Your account is not set up to connect AI apps.' using errcode = '42501';
  end if;
  if not (v_details->>'recent_sign_in')::boolean then
    raise exception 'Sign in again to approve this connection.' using errcode = '42501', hint = 'reauthenticate';
  end if;
  select l->>'role' into v_role from jsonb_array_elements(v_details->'ledgers') l where l->>'profile_code' = p_profile_code;
  if v_role is null then
    raise exception 'That ledger is not yours to connect.' using errcode = '42501';
  end if;
  if p_can_write and (v_role <> 'owner' or not (v_details->>'can_write')::boolean) then
    raise exception 'You can only connect this ledger read only.' using errcode = '42501';
  end if;
  if coalesce(p_code_challenge, '') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(length(p_resource), 0) not between 10 and 300 then
    raise exception 'This connection request is not valid. Start again from your AI app.' using errcode = '22023';
  end if;
  delete from private.mcp_codes where user_id = v_user and connection_code is null;
  insert into private.mcp_codes (code_hash, user_id, profile_code, client_id, redirect_uri, code_challenge, resource,
                                 can_write, credential_stamp)
  values (encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), v_user, p_profile_code, p_client_id, p_redirect_uri,
          p_code_challenge, p_resource, coalesce(p_can_write, false), private.mcp_credential_stamp(v_user));
  return v_code;
end;
$$;

create or replace function public.mcp_connections()
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_user uuid := private.assert_person();
begin
  return jsonb_build_object(
    'enabled', exists (select 1 from private.mcp_users where user_id = v_user and enabled),
    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
               'connection_code', c.connection_code, 'client_name', c.client_name, 'ledger_name', p.name,
               'can_write', private.mcp_can_write(c), 'created_at', c.created_at, 'last_used_at', c.last_used_at,
               'expires_at', c.expires_at, 'local', c.redirect_uri ~ '^http://') order by c.created_at desc)
      from private.mcp_connections c join public.profiles p on p.profile_code = c.profile_code
      where c.user_id = v_user and private.mcp_connection_problem(c) is null and c.refresh_expires_at > now()), '[]'::jsonb),
    'recent_changes', coalesce((
      select jsonb_agg(jsonb_build_object('call_code', x.call_code, 'tool', x.tool, 'client_name', x.client_name,
                                          'outcome', x.outcome, 'at', x.at) order by x.at desc)
      from (select k.call_code, k.tool, c.client_name, k.outcome, k.at
            from private.mcp_calls k join private.mcp_connections c on c.connection_code = k.connection_code
            where c.user_id = v_user and k.is_write
            order by k.at desc limit 20) x), '[]'::jsonb));
end;
$$;

create or replace function public.mcp_disconnect(p_connection_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.assert_person();
begin
  if not exists (select 1 from private.mcp_connections where connection_code = p_connection_code and user_id = v_user) then
    raise exception 'connection not found' using errcode = 'P0002';
  end if;
  perform private.mcp_end_connection(p_connection_code, 'disconnected');
end;
$$;

-- ── audit: a change made through an app says so ─────────────────────────────
create or replace function private.trg_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_code text;
begin
  -- Only user actions are audited; system writes (seeding, ingestion) are not.
  if auth.uid() is null then
    return null;
  end if;
  -- The cascade of a profile delete: there is no profile left to audit (DB-21).
  if not exists (select 1 from public.profiles p where p.profile_code = v_row->>'profile_code') then
    return null;
  end if;
  v_code := coalesce(v_row->>'rule_code', v_row->>'txn_code', v_row->>'review_code', v_row->>'budget_code');
  if tg_table_name = 'transactions' and tg_op = 'UPDATE' then
    if (to_jsonb(new) -> 'manual_category_code', to_jsonb(new) -> 'notes', to_jsonb(new) -> 'exclude_from_spend')
       is not distinct from (to_jsonb(old) -> 'manual_category_code', to_jsonb(old) -> 'notes', to_jsonb(old) -> 'exclude_from_spend') then
      return null;
    end if;
  end if;
  insert into public.audit_events (profile_code, actor, action, entity, entity_code, payload)
  values (v_row->>'profile_code', auth.uid(), lower(tg_op), tg_table_name, v_code,
          case when tg_table_name = 'transactions'
               then jsonb_build_object('manual_category_code', v_row->>'manual_category_code',
                                       'exclude_from_spend', v_row->'exclude_from_spend')
               else v_row - 'pattern_upper' end
          || case when private.mcp_claim('mcp_connection') is null then '{}'::jsonb
                  else jsonb_build_object('via_mcp', private.mcp_claim('mcp_connection')) end);
  return null;
end;
$$;

-- ── housekeeping ────────────────────────────────────────────────────────────
create or replace function private.mcp_cleanup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.mcp_codes where expires_at < now() - interval '1 day';
  delete from private.mcp_calls where not is_write and at < now() - interval '30 days';
  delete from private.mcp_calls where is_write and at < now() - interval '1 year';
  delete from private.mcp_connections where revoked_at < now() - interval '1 year';
  -- Apps that registered and never connected.
  delete from private.mcp_clients cl where cl.created_at < now() - interval '1 day'
    and not exists (select 1 from private.mcp_connections c where c.client_id = cl.client_id)
    and not exists (select 1 from private.mcp_codes k where k.client_id = cl.client_id);
end;
$$;
select cron.schedule('ledger-mcp-cleanup', '37 23 * * *', $$select private.mcp_cleanup()$$);
