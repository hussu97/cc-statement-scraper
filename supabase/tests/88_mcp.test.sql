-- The MCP server's database half (docs/mcp.md): who can connect, that a connection is one person on one
-- ledger, that read only means read only, that no tool can return a credential, a whole card or account
-- number or SMS text, and that stolen or replayed codes and tokens end the connection.
-- All names, numbers and amounts are synthetic.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table k (name text primary key, v text);
grant all on k to authenticated, service_role;
create function pg_temp.v(p text) returns text language sql as $$ select v from k where name = p $$;
create function pg_temp.set(p text, val text) returns text language sql as $$
  insert into k values (p, val) on conflict (name) do update set v = excluded.v returning v $$;
create function pg_temp.h(p text) returns text language sql as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
create function pg_temp.new_user(p_key text) returns text language sql as $$
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't88-' || p_key || '@example.com', now(), 'hash-one', '{}', '{}', now(), now())
  returning pg_temp.set(p_key, id::text) $$;
-- p_age: seconds since the person signed in
create function pg_temp.as_user(p_key text, p_age int default 5) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v(p_key), 'role', 'authenticated',
    'amr', json_build_array(json_build_object('method', 'otp', 'timestamp', floor(extract(epoch from now()))::bigint - p_age)))::text, true) $$;
create function pg_temp.as_system() returns text language sql as $$ select set_config('request.jwt.claims', '', true) $$;
create function pg_temp.res() returns text language sql as $$ select 'https://mcp.example.com/mcp'::text $$;
create function pg_temp.cb() returns text language sql as $$ select 'https://claude.ai/api/mcp/auth_callback'::text $$;
create function pg_temp.challenge() returns text language sql as $$ select repeat('A', 43) $$;
create function pg_temp.exchange(p_code text, p_name text) returns jsonb language sql as $$
  select public.mcp_exchange_code(pg_temp.h(p_code), pg_temp.v('client'), pg_temp.cb(), pg_temp.challenge(), pg_temp.res(),
                                  pg_temp.h('at-' || p_name), pg_temp.h('rt-' || p_name)) $$;
create function pg_temp.call(p_name text, p_tool text, p_args jsonb default '{}', p_key text default null) returns jsonb language sql as $$
  select public.mcp_call(pg_temp.h('at-' || p_name), pg_temp.res(), p_tool, p_args, p_key) $$;
-- A signed-in person approves and the app exchanges the code: connection `p_name`.
create function pg_temp.connect(p_user text, p_profile text, p_write boolean, p_name text) returns jsonb language plpgsql as $$
declare v_code text;
begin
  perform pg_temp.as_user(p_user);
  set local role authenticated;
  v_code := public.mcp_authorize(pg_temp.v('client'), pg_temp.cb(), pg_temp.challenge(), pg_temp.res(), pg_temp.v(p_profile), p_write);
  reset role;
  perform pg_temp.as_system();
  perform pg_temp.set('code-' || p_name, v_code);
  update private.mcp_connections set access_hash = null, refresh_hash = null where access_hash = pg_temp.h('at-' || p_name);
  return pg_temp.exchange(v_code, p_name);
end $$;

-- ── setup ───────────────────────────────────────────────────────────────────
select pg_temp.new_user('alice'), pg_temp.new_user('bob'), pg_temp.new_user('viewer'), pg_temp.new_user('stranger');
select pg_temp.set('pa', private.create_review_demo(pg_temp.v('alice')::uuid))
where not exists (select 1 from public.profiles where key = 'app-review');
select pg_temp.set('pa', p.profile_code) from public.profiles p where p.key = 'app-review' and pg_temp.v('pa') is null;
insert into public.profile_members (profile_code, user_id, role) values (pg_temp.v('pa'), pg_temp.v('alice')::uuid, 'owner') on conflict do nothing;
insert into public.profile_members (profile_code, user_id, role) values (pg_temp.v('pa'), pg_temp.v('viewer')::uuid, 'viewer');
select pg_temp.as_user('alice');
set local role authenticated;
select pg_temp.set('pa2', public.create_profile('t88a2', 'Second'));
reset role;
select pg_temp.as_user('bob');
set local role authenticated;
select pg_temp.set('pb', public.create_profile('t88b', 'Bob'));
reset role;
select pg_temp.as_system();

select private.set_mcp_user('t88-alice@example.com', true), private.set_mcp_user('t88-bob@example.com', true),
       private.set_mcp_user('t88-viewer@example.com', true);
-- Alice is a super admin: in the app she sees Bob's ledger. Through an AI app she must not.
insert into private.super_admins (email) values ('t88-alice@example.com');

-- Canaries: values no tool may ever return.
insert into public.accounts (profile_code, bank_code, kind, account_ref, nickname, currency, account_number, iban)
values (pg_temp.v('pa'), 'FAB', 'current', '310001774411', 'Everyday', 'AED', '900310001774411', 'AE070339000310001774411');
select pg_temp.set('acc', account_code) from public.accounts where account_ref = '310001774411' and profile_code = pg_temp.v('pa');
update public.cards set first6 = '920011', holder_name = 'CANARYHOLDER' where profile_code = pg_temp.v('pa');
insert into public.email_mailboxes (profile_code, provider, mailbox_email, sync_state)
values (pg_temp.v('pa'), 'gmail', 'canarymailbox@example.com', '{"cursor": "CANARYSYNC"}');
insert into public.service_tokens (profile_code, name, token_prefix, token_hash, scopes)
values (pg_temp.v('pa'), 'CANARYTOKENNAME', 'ccs_canaryp', repeat('c', 64), array['sms:ingest']);
insert into public.insights (profile_code, kind, severity, dedupe_key, title, body, data)
values (pg_temp.v('pa'), 'price_change', 'info', 't88', 'Paid with 9200 1122 3344 5566',
        'Card 920011XXXXXX5566, IBAN AE07 0339 0003 1000 1774 411, acct 900310001774411', '{}');
update public.transactions set notes = 'card 9200112233445566' where txn_code =
  (select txn_code from public.transactions where profile_code = pg_temp.v('pa') order by txn_date desc, txn_at desc nulls last, txn_code desc limit 1);
select pg_temp.set('txn', txn_code) from public.transactions where notes = 'card 9200112233445566';
update public.sms_messages set body = 'CANARYSMSBODY' where profile_code = pg_temp.v('pa');
select public.ingest_sms(pg_temp.v('pa'), jsonb_build_array(jsonb_build_object('client_msg_id', gen_random_uuid(),
  'received_at', now(), 'sender', 'ADCBAlert', 'body', 'CANARYSMSBODY an odd message 9200112233445566')));
insert into public.match_reviews (profile_code, subject_type, subject_code, reason, candidates)
select profile_code, 'sms', sms_code, 'unparsed_sms', '[]' from public.sms_messages
where profile_code = pg_temp.v('pa') and body like 'CANARYSMSBODY an odd%'
on conflict do nothing;
select public.save_holding(p_profile_code => pg_temp.v('pa'), p_name => 'Plan', p_kind => 'plan', p_currency => 'USD');
select pg_temp.set('hld', holding_code) from public.holdings where profile_code = pg_temp.v('pa') and name = 'Plan';
insert into public.holding_attachments (profile_code, holding_code, storage_path, file_name, mime_type, size_bytes)
values (pg_temp.v('pa'), pg_temp.v('hld'), 'CANARYPATH/x.pdf', 'cert.pdf', 'application/pdf', 10);

-- ── registering an app ──────────────────────────────────────────────────────
select pg_temp.set('client', public.mcp_register_client('Claude', array[pg_temp.cb()])->>'client_id');
select is(public.mcp_register_client('Claude', array['https://evil.example.com/cb'])->>'error', 'invalid_redirect_uri', 'an unknown https address is refused');
select is(public.mcp_register_client('x', array['https://claude.ai.evil.example.com/api/mcp/auth_callback'])->>'error', 'invalid_redirect_uri', 'a look-alike host is refused');
select is(public.mcp_register_client('x', array['https://claude.ai/api/mcp/auth_callback?next=https://evil.example.com'])->>'error', 'invalid_redirect_uri', 'an extra query is refused');
select is(public.mcp_register_client('x', array['http://localhost@evil.example.com/cb'])->>'error', 'invalid_redirect_uri', 'a userinfo trick is refused');
select is(public.mcp_register_client('x', array['javascript:alert(1)'])->>'error', 'invalid_redirect_uri', 'a script address is refused');
select is(public.mcp_register_client('x', array[pg_temp.cb(), 'https://evil.example.com/cb'])->>'error', 'invalid_redirect_uri', 'one bad address refuses the lot');
select ok(public.mcp_register_client('Claude Code', array['http://localhost:51234/callback']) ? 'client_id', 'a program on this computer may register');
select ok(public.mcp_register_client('Muse', array['https://agent.meta.ai/api/hatch/oauth/callback']) ? 'client_id', 'Muse may register');
select is(public.mcp_register_client('Muse', array['https://agent.meta.ai/api/hatch/oauth/callback/../x'])->>'error', 'invalid_redirect_uri', 'at that address only');
select is(public.mcp_register_client('Muse', array['https://www.meta.ai/api/hatch/oauth/callback'])->>'error', 'invalid_redirect_uri', 'on that host only');
select is(public.mcp_register_client('Claude', array[pg_temp.cb()])->>'client_id', pg_temp.v('client'), 'the same hosted app gets the same id');
select ok(public.mcp_register_client('Claude Code', array['http://localhost:51234/callback'])->>'client_id' <> public.mcp_register_client('Claude Code', array['http://localhost:51234/callback'])->>'client_id', 'two computers do not share one');
select ok(private.mcp_redirect_matches(array['http://localhost:51234/callback'], 'http://localhost:60000/callback'), 'the local port may change');
select ok(not private.mcp_redirect_matches(array['http://localhost:51234/callback'], 'http://127.0.0.1:51234/callback'), 'the local host may not');
select ok(not private.mcp_redirect_matches(array['http://localhost:51234/callback'], 'http://localhost:51234/other'), 'nor the path');

-- ── clients of the REST API can't reach the server's own functions ──────────
select pg_temp.as_user('alice');
set local role authenticated;
select throws_ok($$ select public.mcp_register_client('x', array['http://localhost/cb']) $$, '42501', null, 'a person cannot register an app');
select throws_ok($$ select public.mcp_exchange_code('a','b','c','d','e','f','g') $$, '42501', null, 'nor exchange a code');
select throws_ok($$ select public.mcp_refresh('a','b','c','d','e') $$, '42501', null, 'nor refresh');
select throws_ok($$ select public.mcp_revoke_token('a') $$, '42501', null, 'nor revoke by hash');
select throws_ok($$ select public.mcp_session('a','b') $$, '42501', null, 'nor read a session');
select throws_ok($$ select public.mcp_call('a','b','get_overview') $$, '42501', null, 'nor run an operation');
select throws_ok($$ select * from private.mcp_connections $$, '42501', null, 'nor read the tables');
reset role;
set local role anon;
select throws_ok($$ select public.mcp_connections() $$, '42501', null, 'signed out: no connections');
select throws_ok($$ select public.mcp_call('a','b','get_overview') $$, '42501', null, 'signed out: no operations');
reset role;

-- ── approving ───────────────────────────────────────────────────────────────
create function pg_temp.approve_sql(p_profile text, p_write boolean) returns text language sql as $$
  select format('select public.mcp_authorize(%L, %L, %L, %L, %L, %L)', pg_temp.v('client'), pg_temp.cb(), pg_temp.challenge(), pg_temp.res(), pg_temp.v(p_profile), p_write) $$;
select pg_temp.as_user('stranger');
set local role authenticated;
select throws_ok(pg_temp.approve_sql('pa', false), '42501', 'Your account is not set up to connect AI apps.', 'someone not on the MCP list cannot connect');
reset role;
select pg_temp.as_user('alice', 3600);
set local role authenticated;
select throws_ok(pg_temp.approve_sql('pa', false), '42501', 'Sign in again to approve this connection.', 'an old sign-in cannot approve');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v('alice'), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok(pg_temp.approve_sql('pa', false), '42501', 'Sign in again to approve this connection.', 'nor one with no sign-in time');
reset role;
select pg_temp.as_user('alice');
set local role authenticated;
select throws_ok(pg_temp.approve_sql('pb', false), '42501', 'That ledger is not yours to connect.', 'a super admin cannot connect someone else''s ledger');
reset role;
select pg_temp.as_user('viewer');
set local role authenticated;
select throws_ok(pg_temp.approve_sql('pa', true), '42501', 'You can only connect this ledger read only.', 'a viewer cannot allow changes');
select throws_ok(format('select public.mcp_authorize(%L, %L, %L, %L, %L, false)', pg_temp.v('client'), 'http://localhost:1/cb', pg_temp.challenge(), pg_temp.res(), pg_temp.v('pa')),
                 '22023', null, 'an address the app did not register is refused');
select throws_ok(format('select public.mcp_authorize(%L, %L, %L, %L, %L, false)', pg_temp.v('client'), pg_temp.cb(), '', pg_temp.res(), pg_temp.v('pa')),
                 '22023', null, 'PKCE is required');
reset role;
select pg_temp.as_system();

-- ── the code ────────────────────────────────────────────────────────────────
select is(pg_temp.connect('alice', 'pa', true, 'w') - 'expires_in', '{"can_write": true}'::jsonb, 'approve, exchange: connected with changes allowed');
select is((select count(*)::int from private.mcp_codes where code_hash = pg_temp.v('code-w')), 0, 'the code is stored as a hash only');
select ok(pg_temp.call('w', 'get_overview') ? 'result', 'and it works');
select is(pg_temp.exchange(pg_temp.v('code-w'), 'w-again')->>'error', 'invalid_grant', 'a code works once');
select is(pg_temp.call('w', 'get_overview')->>'error', 'UNAUTHORIZED', 'and replaying it ends the connection it made');

select pg_temp.as_user('alice');
set local role authenticated;
select pg_temp.set('code-x', public.mcp_authorize(pg_temp.v('client'), pg_temp.cb(), pg_temp.challenge(), pg_temp.res(), pg_temp.v('pa'), false));
reset role;
select pg_temp.as_system();
select is(public.mcp_exchange_code(pg_temp.h(pg_temp.v('code-x')), pg_temp.v('client'), pg_temp.cb(), repeat('B', 43), pg_temp.res(), pg_temp.h('q'), pg_temp.h('r'))->>'error',
          'invalid_grant', 'the wrong PKCE verifier is refused');
select is(pg_temp.exchange(pg_temp.v('code-x'), 'x')->>'error', 'invalid_grant', 'and spends the code');

-- ── reads: every tool runs, and none leaks ──────────────────────────────────
select pg_temp.connect('alice', 'pa', true, 'w');
select pg_temp.connect('viewer', 'pa', false, 'r');
select pg_temp.connect('bob', 'pb', true, 'b');
create function pg_temp.args(p_tool text) returns jsonb language sql as $$
  select jsonb_build_object('from', (current_date - 60), 'to', current_date, 'account_code', case when p_tool in ('get_account_ledger','get_account_balance_history') then pg_temp.v('acc') end,
    'holding_code', pg_temp.v('hld'), 'group_by', 'category', 'quote', 'gold_24k', 'isin', 'XS0000000000',
    'match_type', 'contains', 'pattern', 'A', 'category_code', case when p_tool = 'preview_rule' then (select category_code from public.categories where profile_code = pg_temp.v('pa') limit 1) end,
    'txn_code', pg_temp.v('txn'), 'days', jsonb_build_array(current_date),
    'stmt_code', (select stmt_code from public.statements where profile_code = pg_temp.v('pa') limit 1),
    'merchant_code', case when p_tool = 'get_merchant' then (select merchant_code from public.transactions where profile_code = pg_temp.v('pa') and merchant_code is not null limit 1) end)
$$;
create temp table reads as
  select t.tool, pg_temp.call(case when row_number() over () % 2 = 0 then 'w' else 'r' end, t.tool, pg_temp.args(t.tool)) as out
  from unnest(private.mcp_tool_names()) t(tool) cross join lateral private.mcp_operation(t.tool) o where not o.is_write;
select is((select count(*)::int from reads), 49, 'every read tool was called');
-- No broker account or structured note in this ledger: those three say so.
select is((select array_agg(tool || ':' || (out->>'error') order by tool) from reads where out ? 'error'
           and not (tool in ('get_broker_portfolio', 'get_broker_position', 'get_structured_note') and out->>'error' = 'NOT_FOUND')),
          null, 'every read tool runs, inside a read-only transaction');
select is((select array_agg(tool) from reads
           where out::text ~* 'CANARY|ccs_|920011|9200 ?1122|900310001774411|310001774411|AE07|0339|token_hash|storage_path'),
          null, 'no read tool returns a card, account or IBAN number, SMS text, a token, a mailbox or a file path');
select ok((select out::text from reads where tool = 'list_accounts') like '%"account_ref": "•••• 4411"%', 'an account shows its last four digits');
select ok((select bool_and(c->>'last4' ~ '^•••• [0-9]{4}$') from reads, jsonb_array_elements(out->'result') a, jsonb_array_elements(a->'cards') c where tool = 'list_accounts'),
          'a card shows its last four digits');
select ok((select out->'result'->'transaction'->>'notes' from reads where tool = 'get_transaction') = 'card •••• 5566', 'a card number in a note is masked');
select is((select i->>'title' || ' / ' || (i->>'body') from reads, jsonb_array_elements(out->'result') i where tool = 'list_insights' and i->>'title' like 'Paid%'),
          'Paid with •••• 5566 / Card •••• 5566, IBAN •••• 4411, acct •••• 4411', 'and so are the ones in an insight');
select ok((select (out->'result'->>'total')::int from reads where tool = 'list_transactions') > 0, 'transactions are listed');

-- ── masking, on its own ─────────────────────────────────────────────────────
select is(private.mcp_mask_text(t), w, 'mask: ' || t) from (values
  ('9200112233445566', '•••• 5566'), ('pay 9200-1122-3344-5566 now', 'pay •••• 5566 now'), ('920011223344556', '•••• 4556'),
  ('920011******5566', '•••• 5566'), ('9200 11** **** 5566', '•••• 5566'), ('9200XXXXXXXX5566', '•••• 5566'),
  ('AE070339000310001774411', '•••• 4411'), ('AE07 0339 0003 1000 1774 411', '•••• 4411'), ('ae07 0339 0003 1000 1774 411 to Alice', '•••• 4411 to Alice'), ('CZ9200000000310001774411', '•••• 4411'), ('acct 310001774', 'acct •••• 1774'),
  ('2026-10-04', '2026-10-04'), ('2026-10-04T10:11:12.123456+00:00', '2026-10-04T10:11:12.123456+00:00'), ('1234567890.12', '1234567890.12'),
  ('stmt_9200_1122_3344_5566.pdf', 'stmt_•••• 5566.pdf'), ('9200/1122/3344/5566', '•••• 5566'), ('9200  1122  3344  5566', '•••• 5566'),
  ('9200–1122–3344–5566', '•••• 5566'), ('9200 1122 3344 5566', '•••• 5566'), ('9200 1122 3344 5566', '•••• 5566'), ('9200.1122.3344.5566', '•••• 5566'), ('9200 1122 XXXX 5566', '•••• 5566'),
  ('٩٢٠٠١١٢٢٣٣٤٤٥٥٦٦', '•••• 5566'), ('９２００１１２２３３４４５５６６', '•••• 5566'), ('920011223344.5566', '•••• 5566'), ('1234567.89', '1234567.89'),
  ('AC3100017744', 'AC•••• 7744'), ('9200   1122   3344   5566', '•••• 5566'), ('9200,1122,3344,5566', '•••• 5566'), ('9200|1122|3344|5566', '•••• 5566'),
  ('9200 - 1122 - 3344 - 5566', '•••• 5566'), ('(9200)(1122)(3344)(5566)', '(•••• 5566)'), ('9200 1122 3344 556', '•••• 4556'), ('3100 0177 44', '•••• 7744'), ('310-001-7744', '•••• 7744'),
  ('31000177', '•••• 0177'), ('20261004', '20261004'), ('920011------5566', '•••• 5566'), ('9200 11.. .... 5566', '•••• 5566'), ('card 920011 ending 5566', 'card •••• ending 5566'),
  ('९२००११२२३३४४५५६६', '•••• 5566'), ('2026-10-04 1250.50', '2026-10-04 1250.50'), ('1250.50 1300.25 1400.00', '1250.50 1300.25 1400.00'), ('AED 1,234,567.89 on 04/10/2026', 'AED 1,234,567.89 on 04/10/2026'), ('a/c 3100 0177 4411', 'a/c •••• 4411'), ('+971 50 000 1234', '+•••• 1234'), ('2026-10-04 10:15', '2026-10-04 10:15'), ('SIZE 10 XXL', 'SIZE 10 XXL'), ('txn_01mavk7bnfgnbef123456789sh', 'txn_01mavk7bnfgnbef123456789sh'),
  ('CAREEM 12345 DUBAI', 'CAREEM 12345 DUBAI')) x(t, w);
select is(private.mcp_mask('{"n": 9200112233445566, "9200112233445566": 1, "count": 1234, "amount": 1234567890.12}'),
          '{"n": "•••• 5566", "•••• 5566": 1, "count": 1234, "amount": 1234567890.12}'::jsonb, 'long whole numbers and keys are masked, amounts and counts are not');
select is(private.mcp_mask(jsonb_build_object('t', E'9200\t1122\n3344\u200b5566')), '{"t": "•••• 5566"}'::jsonb, 'whatever separates the groups');
select is(private.mcp_mask('{"isin": "XS0000000000", "q": "XS0000000000"}'), '{"isin": "XS0000000000", "q": "XS•••• 0000"}'::jsonb, 'an ISIN stays whole where it is the ISIN');
select is(private.mcp_mask('{"iban": "AE070339000310001774411", "password": "p", "FAB_PDF_PASSWORD": "p", "ADCB_CID": "1", "card_last4s": ["9201"], "color_token": "c", "n": [{"refresh_token": "x", "ok": 1}], "sms_code": "s", "body": "b"}'),
          '{"iban": "•••• 4411", "card_last4s": ["•••• 9201"], "color_token": "c", "n": [{"ok": 1}], "sms_code": "s"}'::jsonb, 'credentials are dropped, identifiers masked, at any depth');

-- ── a masked number can't be found by searching for it ─────────────────────
update public.transactions set notes = null, description = 'TRANSFER TO 310001774411' where txn_code = pg_temp.v('txn');
select pg_temp.connect('viewer', 'pa', false, 'r');
select is(pg_temp.call('r', 'list_transactions', '{"q": "TRANSFER TO 3"}')->'result'->>'total', '0', 'a hidden digit does not match');
select is(pg_temp.call('r', 'list_transactions', '{"q": "٣١٠"}')->'result'->>'total', '0', 'in any script');
select is(pg_temp.call('r', 'list_transactions', '{"q": "TRANSFER TO •••• 4411"}')->'result'->>'total', '1', 'what is shown does');
select is(pg_temp.call('r', 'list_transactions', '{"q": "transfer to"}')->'result'->>'total', '1', 'and so do words');
select is((select count(*)::int from (values ('get_transactions_summary', '{"filter": {"q": "TO 3"}}'), ('get_day_totals', '{"days": ["2026-10-01"], "filter": {"q": "3"}}'),
             ('get_spend_series', '{"from": "2026-10-01", "to": "2026-10-02", "q": "TO 3"}'), ('get_spend_breakdown', '{"from": "2026-10-01", "to": "2026-10-02", "group_by": "bank", "q": "TO 3"}'),
             ('search_merchants', '{"q": "TO 3"}'), ('preview_rule', '{"match_type": "regex", "pattern": "TO [0-4]", "category_code": "x"}'), ('preview_rule', '{"match_type": "contains", "pattern": "TO ٣", "category_code": "x"}')) x(tool, a)
           where pg_temp.call('r', x.tool, x.a::jsonb)->>'error' = 'INVALID'), 7, 'the searches that match stored text take no digits');
select is(pg_temp.call('w', 'create_rule', jsonb_build_object('match_type', 'contains', 'pattern', 'TO 3', 'category_code', (select category_code from public.categories where profile_code = pg_temp.v('pa') limit 1)))->>'error',
          'INVALID', 'nor does a rule, which would show by what it changed');
select is(pg_temp.call('w', 'save_holding', '{"name": "x", "kind": "plan", "currency": "USD", "link_pattern": "TO 3"}')->>'error', 'INVALID', 'nor a link pattern');

update public.holdings set link_pattern = 'PLAN 77' where holding_code = pg_temp.v('hld');
select ok(pg_temp.call('w', 'save_holding', jsonb_build_object('holding_code', pg_temp.v('hld'), 'name', 'Plan B', 'kind', 'plan', 'currency', 'USD')) ? 'result', 'editing a holding here');
select is((select name || '/' || link_pattern from public.holdings where holding_code = pg_temp.v('hld')), 'Plan B/PLAN 77', 'keeps a link pattern the app can''t send back');

-- ── a proposed format is a message with the values cut out ──────────────────
insert into public.sms_templates (bank_code, name, sender_pattern, body_pattern, field_groups, msg_kind, active, source, examples)
values ('ADCB', 't88', 'ADCBAlert', 'CANARYSMSBODY an odd message ([0-9]+)', '{"amount": 1}', 'purchase', false, 'llm', '[{"sender": "ADCBAlert", "body": "CANARYSMSBODY an odd message 12", "fields": {}}]');
update public.match_reviews set candidates = (select jsonb_build_array(jsonb_build_object('template_code', template_code)) from public.sms_templates where name = 't88')
where profile_code = pg_temp.v('pa') and reason = 'unparsed_sms' and status = 'open';
select ok(pg_temp.call('r', 'list_reviews')::text ~ '"name": "t88"', 'a review shows that a format is proposed');
select ok(pg_temp.call('r', 'list_reviews')::text !~ 'CANARY', 'but not the wording it was made from');
select is(pg_temp.call('w', 'decide_sms_format', (select jsonb_build_object('template_code', template_code) from public.sms_templates where name = 't88'))->>'error', 'INVALID', 'no answer is not a rejection');
select is((select count(*)::int from public.sms_templates where name = 't88'), 1, 'and deletes nothing');

-- ── one ledger per connection ───────────────────────────────────────────────
select is(pg_temp.call('b', 'get_transaction', jsonb_build_object('txn_code', pg_temp.v('txn')))->>'error', 'NOT_FOUND', 'another ledger''s transaction is not found');
select is(pg_temp.call('b', 'update_transaction', jsonb_build_object('txn_code', pg_temp.v('txn'), 'notes', 'x'))->>'error', 'NOT_FOUND', 'nor changed');
select is(pg_temp.call('b', 'set_transaction_category', jsonb_build_object('txn_code', pg_temp.v('txn')))->>'error', 'FORBIDDEN', 'nor categorised');
select is(pg_temp.call('b', 'list_transactions', jsonb_build_object('profile_code', pg_temp.v('pa')))->'result'->>'total', '0', 'naming another ledger changes nothing');
select is(pg_temp.call('b', 'resolve_review', jsonb_build_object('review_code', (select review_code from public.match_reviews where profile_code = pg_temp.v('pa') and status = 'open' limit 1), 'action', '{"dismiss": true}'::jsonb))->>'error',
          'FORBIDDEN', 'nor another ledger''s review');
-- Alice owns two ledgers and is a super admin; this connection is for the second one.
select pg_temp.set('client1', pg_temp.v('client'));
select pg_temp.set('client', public.mcp_register_client('Other app', array[pg_temp.cb()])->>'client_id');
select pg_temp.connect('alice', 'pa2', true, 'a2');
select is(pg_temp.call('a2', 'set_transaction_category', jsonb_build_object('txn_code', pg_temp.v('txn')))->>'error', 'FORBIDDEN', 'my own other ledger is out of reach');
select is(pg_temp.call('a2', 'update_transaction', jsonb_build_object('txn_code', pg_temp.v('txn'), 'notes', 'x'))->>'error', 'NOT_FOUND', 'in every way');
select pg_temp.set('client', pg_temp.v('client1'));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v('alice'), 'role', 'authenticated', 'mcp_connection', 'mcn_x', 'mcp_profile', pg_temp.v('pa2'), 'mcp_write', false)::text, true);
set local role authenticated;
select is(authz.my_profile_codes(), array[pg_temp.v('pa2')], 'RLS itself sees one ledger inside an operation');
select is(authz.my_owned_profile_codes(), '{}'::text[], 'and nothing to change on a read-only one');
select is(authz.is_super_admin(), false, 'super admin does not apply');
select throws_ok(format('select public.overview(%L)', pg_temp.v('pb')) || ' where false union all select to_jsonb(public.cash_position(' || quote_literal(pg_temp.v('pb')) || '))', '42501', null, 'nor do the RPCs');
select throws_ok($$ select public.mcp_connections() $$, '42501', null, 'an operation cannot manage connections');
reset role;
select pg_temp.as_user('alice');
set local role authenticated;
select ok(pg_temp.v('pb') = any (authz.my_profile_codes()), 'a super admin in the app still sees every ledger');
reset role;
select pg_temp.as_system();

-- ── read only is read only ──────────────────────────────────────────────────
select is((select count(*)::int from unnest(private.mcp_tool_names()) t(tool) cross join lateral private.mcp_operation(t.tool) o
           where o.is_write and pg_temp.call('r', t.tool)->>'error' is distinct from 'READ_ONLY'), 0, 'a read-only connection runs no change at all');
select is((select count(*)::int from private.mcp_calls c join private.mcp_connections n using (connection_code)
           where n.user_id = pg_temp.v('viewer')::uuid and c.is_write), 0, 'and none is recorded as run');
update public.profile_members set role = 'viewer' where user_id = pg_temp.v('bob')::uuid;
select is(pg_temp.call('b', 'rename_ledger', '{"name": "x"}')->>'error', 'READ_ONLY', 'losing ownership takes changes away at once');
update public.profile_members set role = 'owner' where user_id = pg_temp.v('bob')::uuid;
select is(pg_temp.call('w', 'run_sql', '{}')->>'error', 'UNKNOWN_TOOL', 'there is no such thing as an unlisted tool');

-- ── changes ─────────────────────────────────────────────────────────────────
-- A fresh connection: the reads above count against the per-minute limit.
select pg_temp.connect('alice', 'pa', true, 'w');
select is(pg_temp.call('w', 'update_transaction', jsonb_build_object('txn_code', pg_temp.v('txn'), 'notes', 'lunch'))->'result'->>'notes', 'lunch', 'a note is saved');
select is((select exclude_from_spend from public.transactions where txn_code = pg_temp.v('txn')), false, 'and what was not named is untouched');
select is((select count(*)::int from public.audit_events where profile_code = pg_temp.v('pa') and entity = 'transactions' and actor = pg_temp.v('alice')::uuid
           and payload->>'via_mcp' = (select connection_code from private.mcp_connections where access_hash = pg_temp.h('at-w'))), 1, 'the audit names the person and the app');
select pg_temp.set('cat', pg_temp.call('w', 'create_category', '{"name": "T88", "kind": "spend"}')->'result'->>'category_code');
select ok(pg_temp.v('cat') like 'cat_%', 'a category is created');
select is(pg_temp.call('w', 'update_category', jsonb_build_object('category_code', pg_temp.v('cat'), 'archived', true))->'result'->>'archived', 'true', 'and archived');
select pg_temp.set('rule', pg_temp.call('w', 'create_rule', jsonb_build_object('category_code', pg_temp.v('cat'), 'match_type', 'contains', 'pattern', 'TEST SHOP'))->'result'->>'rule_code');
select is(pg_temp.call('w', 'update_rule', jsonb_build_object('rule_code', pg_temp.v('rule'), 'active', false))->'result'->>'pattern', 'TEST SHOP', 'a rule is created and changed');
select is(pg_temp.call('w', 'delete_rule', jsonb_build_object('rule_code', pg_temp.v('rule')))->'result'->>'done', 'true', 'and deleted');
select is(pg_temp.call('w', 'delete_rule', jsonb_build_object('rule_code', pg_temp.v('rule')))->>'error', 'NOT_FOUND', 'once');
select pg_temp.set('bud', pg_temp.call('w', 'create_budget', '{"amount_aed": "900.00", "effective_from": "2026-10-01"}', 'budget-key-1')->'result'->>'budget_code');
select ok(pg_temp.call('w', 'create_budget', '{"amount_aed": "900.00", "effective_from": "2026-10-01"}', 'budget-key-1')->'result' ? 'already_applied_at', 'the same key does not create it twice');
select is(pg_temp.call('w', 'create_budget', '{"amount_aed": "901.00", "effective_from": "2026-10-01"}', 'budget-key-1')->>'error', 'IDEMPOTENCY_KEY_REUSED', 'nor pass for another change');
select is(pg_temp.call('w', 'update_budget', jsonb_build_object('budget_code', pg_temp.v('bud'), 'amount_aed', '950.00'))->'result'->>'amount_aed', '950.00', 'a budget is changed');
select is(pg_temp.call('w', 'delete_budget', jsonb_build_object('budget_code', pg_temp.v('bud')))->'result'->>'done', 'true', 'and deleted');
select is(pg_temp.call('w', 'create_budget', '{"amount_aed": "-5", "effective_from": "2026-10-01"}')->>'error', 'INVALID', 'a bad amount is refused in plain words');
select is(pg_temp.call('w', 'record_account_balance', jsonb_build_object('account_code', pg_temp.v('acc'), 'balance', '1500.00'))->'result'->>'done', 'true', 'a balance is recorded');
select pg_temp.set('entry', pg_temp.call('w', 'add_account_entry', jsonb_build_object('account_code', pg_temp.v('acc'), 'direction', 'credit', 'amount', '20.00', 'entry_date', current_date))->'result'->>'result');
select is(pg_temp.call('w', 'remove_account_entry', jsonb_build_object('entry_code', pg_temp.v('entry')))->'result'->>'done', 'true', 'an entry is added and removed');
select is(pg_temp.call('w', 'update_account', jsonb_build_object('account_code', pg_temp.v('acc'), 'nickname', 'Daily'))->'result'->>'nickname', 'Daily', 'an account is renamed');
select is(pg_temp.call('w', 'record_holding_value', jsonb_build_object('holding_code', pg_temp.v('hld'), 'value', '100.00'))->'result'->>'done', 'true', 'a holding is valued');
select is(pg_temp.call('w', 'add_holding_flow', jsonb_build_object('holding_code', pg_temp.v('hld'), 'kind', 'contribution', 'flow_date', current_date, 'amount', '10.00', 'amount_aed', '36.70'))->'result'->>'done', 'true', 'and paid into');
select is(pg_temp.call('w', 'bulk_update_transactions', jsonb_build_object('txn_codes', jsonb_build_array(pg_temp.v('txn')), 'patch', '{"exclude_from_spend": true}'::jsonb))->'result'->>'result', '1', 'bulk changes count what changed');
select is(pg_temp.call('w', 'rename_ledger', '{"name": "Home"}')->'result'->>'name', 'Home', 'the ledger is renamed');
select is((select count(*)::int from private.mcp_calls c join private.mcp_connections n using (connection_code)
           where n.user_id = pg_temp.v('alice')::uuid and c.is_write and c.args::text ~ '9200112233445566'), 0, 'recorded arguments are masked');

-- ── no argument means nothing, not everything ───────────────────────────────
select is(pg_temp.call('w', 'retry_documents', '{"doc_codes": []}')->'result'->>'result', '0', 'an empty list reads no document again');
select is(pg_temp.call('w', 'retry_documents', '{}')->'result'->>'result', '0', 'nor does a missing one');
select is((select count(*)::int from (values ('{}'), ('{"q": " "}'), ('{"q": ","}'), ('{"from": "0001-01-01"}'), ('{"from": "2020-01-01", "to": "2026-12-31"}'), ('{"scope": "spending"}')) x(f)
           where pg_temp.call('w', 'bulk_update_transactions', jsonb_build_object('patch', '{"exclude_from_spend": true}'::jsonb, 'filter', x.f::jsonb))->>'error' = 'INVALID'), 6, 'a bulk change can''t mean the whole ledger');
select ok(pg_temp.call('w', 'bulk_update_transactions', '{"patch": {"exclude_from_spend": true}, "filter": {"q": "no such shop"}}') ? 'result', 'and a narrow one runs');
select pg_temp.call('w', 'rename_ledger', '{"name": "Fund 111111114411"}', 'mask-key-1');
select is(pg_temp.call('w', 'rename_ledger', '{"name": "Fund 222222224411"}', 'mask-key-1')->>'error', 'IDEMPOTENCY_KEY_REUSED', 'two changes that mask alike are still two changes');

-- ── refresh, replay, and what ends a connection ─────────────────────────────
create function pg_temp.refresh(p_old text, p_new text) returns jsonb language sql as $$
  select public.mcp_refresh(pg_temp.h('rt-' || p_old), pg_temp.v('client'), null, pg_temp.h('at-' || p_new), pg_temp.h('rt-' || p_new)) $$;
select ok(pg_temp.refresh('w', 'w2') ? 'expires_in', 'a refresh token gives new tokens');
select is(pg_temp.call('w', 'get_net_worth')->>'error', 'UNAUTHORIZED', 'the old access token stops');
select ok(pg_temp.call('w2', 'get_net_worth') ? 'result', 'the new one works');
select is(pg_temp.refresh('w', 'w3')->>'error', 'invalid_grant', 'a spent refresh token is refused');
select ok(pg_temp.call('w2', 'get_net_worth') ? 'result', 'two refreshes that crossed do not end it');
update private.mcp_spent_tokens set spent_at = now() - interval '5 minutes';
select is(pg_temp.refresh('w', 'w3')->>'error', 'invalid_grant', 'replayed later');
select is(pg_temp.call('w2', 'get_net_worth')->>'error', 'UNAUTHORIZED', 'it ends the connection');
select is(pg_temp.refresh('w2', 'w3')->>'error', 'invalid_grant', 'for good');

select is(public.mcp_call(pg_temp.h('at-r'), 'https://other.example.com/mcp', 'get_overview')->>'error', 'UNAUTHORIZED', 'a token for this server works on this server only');
update private.mcp_connections set access_expires_at = now() where access_hash = pg_temp.h('at-r');
select is(pg_temp.call('r', 'get_overview')->>'error', 'UNAUTHORIZED', 'an access token expires');
select ok(pg_temp.refresh('r', 'r2') ? 'expires_in', 'and is refreshed');
update private.mcp_connections set expires_at = now() where access_hash = pg_temp.h('at-r2');
select is(pg_temp.refresh('r2', 'r3')->>'error', 'invalid_grant', 'after 90 days the person approves again');

select pg_temp.connect('alice', 'pa', true, 'e');
update auth.users set encrypted_password = 'hash-two' where id = pg_temp.v('alice')::uuid;
select is(pg_temp.call('e', 'get_overview')->>'error', 'UNAUTHORIZED', 'a new password ends connections');
select pg_temp.connect('alice', 'pa', true, 'e');
update auth.users set banned_until = now() + interval '1 day' where id = pg_temp.v('alice')::uuid;
select is(pg_temp.call('e', 'get_overview')->>'error', 'UNAUTHORIZED', 'so does a ban');
update auth.users set banned_until = null where id = pg_temp.v('alice')::uuid;
select is(pg_temp.call('e', 'get_overview')->>'error', 'UNAUTHORIZED', 'and lifting it does not bring the connection back');
select pg_temp.connect('alice', 'pa', true, 'e');
delete from public.profile_members where user_id = pg_temp.v('alice')::uuid and profile_code = pg_temp.v('pa');
select is(pg_temp.call('e', 'get_overview')->>'error', 'UNAUTHORIZED', 'leaving the ledger ends it, super admin or not');
insert into public.profile_members (profile_code, user_id, role) values (pg_temp.v('pa'), pg_temp.v('alice')::uuid, 'owner');
select pg_temp.connect('alice', 'pa', true, 'e');
select pg_temp.set('conn', connection_code) from private.mcp_connections where access_hash = pg_temp.h('at-e');
select pg_temp.as_user('bob');
set local role authenticated;
select throws_ok(format('select public.mcp_disconnect(%L)', pg_temp.v('conn')), 'P0002', null, 'someone else''s connection is not mine to end');
select is(jsonb_array_length(public.mcp_connections()->'connections'), 1, 'I see my own connections');
reset role;
select pg_temp.as_user('alice');
set local role authenticated;
select lives_ok(format('select public.mcp_disconnect(%L)', pg_temp.v('conn')), 'I can end mine');
reset role;
select pg_temp.as_system();
select is(pg_temp.call('e', 'get_overview')->>'error', 'UNAUTHORIZED', 'and it stops on the next call');
select pg_temp.connect('alice', 'pa', true, 'e');
select public.mcp_revoke_token(pg_temp.h('rt-e'));
select is(pg_temp.call('e', 'get_overview')->>'error', 'UNAUTHORIZED', 'the app can end it too');
select private.set_mcp_user('t88-bob@example.com', false);
select is(pg_temp.call('b', 'get_overview')->>'error', 'UNAUTHORIZED', 'turning MCP off for a person ends theirs');

-- ── limits, and leaving nothing behind ──────────────────────────────────────
select pg_temp.connect('viewer', 'pa', false, 'l');
insert into private.mcp_calls (connection_code, tool, is_write) select connection_code, 'x', false from private.mcp_connections, generate_series(1, 120)
where access_hash = pg_temp.h('at-l');
select is(pg_temp.call('l', 'get_overview')->>'error', 'RATE_LIMITED', '120 calls a minute');
select is(current_setting('role'), 'none', 'the caller''s role is restored');
select is(coalesce(current_setting('request.jwt.claims', true), ''), '', 'and its claims');
select is(current_setting('transaction_read_only'), 'off', 'and the transaction can write again');
update private.mcp_connections set expires_at = now() - interval '2 years' where access_hash = pg_temp.h('at-l');
select lives_ok($$ select private.mcp_cleanup() $$, 'the nightly cleanup runs');
select is((select count(*)::int from private.mcp_connections where access_hash = pg_temp.h('at-l')), 0, 'and clears connections that lapsed long ago');

select * from finish();
rollback;
