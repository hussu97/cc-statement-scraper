-- MCP server, part 2: what a connection can run (docs/mcp.md).
--
-- private.mcp_operation() is the whole surface: each tool is one fixed statement, $1 = its arguments,
-- $2 = the connection's ledger. Arguments are only ever bound, never spliced into SQL, and there is no
-- "run this query" tool. public.mcp_call() runs a statement as the person (role `authenticated`, so RLS and
-- every RPC's own check apply), reads inside a read-only subtransaction, and masks the result before
-- it leaves the database.
--
-- Adding a tool: a new migration that redefines mcp_operation + mcp_tool_names, and its schema in
-- supabase/functions/mcp/tools.ts (a Deno test compares the two lists).
-- Never added: anything that reads or writes credentials, members, tokens, raw SMS text or files.

-- ── masking ─────────────────────────────────────────────────────────────────
-- Card, account and IBAN numbers inside free text keep their last four digits at most.
create or replace function private.mcp_mask_text(t text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  -- Arabic, Persian and full-width digits are digits too.
  t := translate(t, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９', '012345678901234567890123456789');
  -- A row code and a decimal amount are not account numbers.
  if t is null or t !~ '[0-9]{2}' or t ~ '^[a-z]{2,4}_[0-9a-z]{26}$' or t ~ '^-?[0-9]{1,12}\.[0-9]+$' then
    return t;
  end if;
  -- IBAN, together or in groups of four
  t := regexp_replace(t, '(?<![A-Za-z0-9])[A-Z]{2}[0-9]{2}[A-Z0-9]{7,26}([A-Z0-9]{4})(?![A-Za-z0-9])', '•••• \1', 'g');
  t := regexp_replace(t, '(?<![A-Za-z0-9])[A-Z]{2}[0-9]{2}(?:[ \u00a0_/–-]{1,2}[A-Z0-9]{4}){3,7}(?:[ \u00a0_/–-]{1,2}[A-Z0-9]{1,3})?(?![A-Za-z0-9])', '••••', 'g');
  -- a card number the bank half-masked, which still shows its first digits
  t := regexp_replace(t, '[0-9]{4}(?:[ \u00a0-]?[0-9]{2,4}){0,2}[ \u00a0-]?[*xX•#]{2,}[*xX•# \u00a0-]*([0-9]{2,4})?', '•••• \1', 'g');
  -- a card number, however it is broken up; then a shorter number in groups
  t := regexp_replace(t, '(?<![0-9])(?:[0-9][ \u00a0._/–-]{0,2}){9,15}([0-9]{4})(?![0-9])', '•••• \1', 'g');
  t := regexp_replace(t, '(?<![0-9])(?:[0-9][ \u00a0-]?){7,8}([0-9]{4})(?![0-9])', '•••• \1', 'g');
  -- any other long number: account, customer and phone numbers
  t := regexp_replace(t, '(?<![0-9])[0-9]{5,}([0-9]{4})(?![0-9])', '•••• \1', 'g');
  return t;
end;
$$;

create or replace function private.mcp_mask(j jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := '{}'::jsonb;
  k text;
  e jsonb;
begin
  case jsonb_typeof(j)
  when 'object' then
    for k, e in select key, value from jsonb_each(j) loop
      -- Never leaves the database, whatever returned it: credentials, raw bank text, files, people's ids.
      if k in ('token', 'token_hash', 'token_prefix', 'access_token', 'refresh_token', 'api_key', 'api_secret', 'sync_state',
               'raw', 'body_hash', 'parsed_fields', 'examples', 'first6', 'storage_path', 'termsheet_path', 'logo_path',
               'sha256', 'source_ref', 'line_key', 'legacy_fingerprint', 'client_msg_id', 'metadata', 'extracted_terms',
               'user_id', 'created_by', 'resolved_by', 'dismissed_by', 'archived_by', 'actor', 'sender', 'card_holder',
               'holder_name', 'mailbox_email', 'sender_allowlist')
         or k ~* '(^|_)(password|passcode|secret|cvv|cvc|otp|pin|cid)($|_)'
         or (k = 'body' and (j ? 'sms_code' or j ? 'parse_status')) then
        continue;
      -- Numbers that identify a card or an account: the last four digits.
      elsif k ~* '(last4|last4s|iban|account_ref|account_number|account_no|card_number|portfolio_ref|contract_ref|external_ref|external_id|folio|statement_reference)$'
        and jsonb_typeof(e) in ('string', 'number') then
        v := v || jsonb_build_object(k, case when e #>> '{}' = '' then '' else '•••• ' || right(e #>> '{}', 4) end);
      elsif k ~* 'last4s$' and jsonb_typeof(e) = 'array' then
        v := v || jsonb_build_object(k, (select coalesce(jsonb_agg('•••• ' || right(x, 4)), '[]'::jsonb) from jsonb_array_elements_text(e) x));
      elsif k ~ '(^|_)isin$' and e #>> '{}' ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$' then
        v := v || jsonb_build_object(k, e);  -- a security's public id, and an argument of get_broker_position
      else
        v := v || jsonb_build_object(k, private.mcp_mask(e));
      end if;
    end loop;
    return v;
  when 'array' then
    return (select coalesce(jsonb_agg(private.mcp_mask(x) order by o), '[]'::jsonb) from jsonb_array_elements(j) with ordinality a(x, o));
  when 'string' then
    return to_jsonb(private.mcp_mask_text(j #>> '{}'));
  else
    return j;
  end case;
end;
$$;

-- ── the operations ──────────────────────────────────────────────────────────
create or replace function private.mcp_operation(p_tool text)
returns table (is_write boolean, query text)
language plpgsql
immutable
set search_path = ''
as $fn$
begin
  case p_tool
  -- reads
  when 'get_overview' then return query select false, $q$
    select public.overview($2, ($1->>'month')::date)$q$::text;
  when 'get_filter_options' then return query select false, $q$
    select public.filter_meta($2)$q$::text;
  when 'list_transactions' then return query select false, $q$
    with f as (
      select t.* from public.v_transactions t
      where t.profile_code = $2
        and (coalesce(($1->>'spending_only')::boolean, false) = false or t.in_spending)
        and ($1->>'from' is null or t.txn_date >= ($1->>'from')::date)
        and ($1->>'to' is null or t.txn_date <= ($1->>'to')::date)
        and ($1->>'account_code' is null or t.account_code = $1->>'account_code')
        and ($1->>'card_code' is null or t.card_code = $1->>'card_code')
        and ($1->>'merchant_code' is null or t.merchant_code = $1->>'merchant_code')
        and ($1->>'category_code' is null or t.category_code = $1->>'category_code'
             or ($1->>'category_code' = 'none' and t.category_code is null))
        and ($1->>'status' is null or t.status = $1->>'status')
        and ($1->>'kind' is null or t.kind = $1->>'kind')
        and ($1->>'direction' is null or t.direction = $1->>'direction')
        and ($1->>'source' is null
             or ($1->>'source' = 'sms' and t.has_sms and not t.has_statement)
             or ($1->>'source' = 'statement' and t.has_statement and not t.has_sms)
             or ($1->>'source' = 'both' and t.has_sms and t.has_statement))
        and ($1->>'min_aed' is null or t.amount_aed >= ($1->>'min_aed')::numeric)
        and ($1->>'max_aed' is null or t.amount_aed <= ($1->>'max_aed')::numeric)
        and ($1->>'q' is null
             or strpos(lower(t.description), lower(left(btrim($1->>'q'), 80))) > 0
             or strpos(lower(t.merchant_name), lower(left(btrim($1->>'q'), 80))) > 0)
    ), page as (
      select f.txn_code, f.txn_date, f.txn_at, f.posting_date, f.description, f.merchant_code, f.merchant_name, f.direction,
             f.kind, f.status, f.amount_original::text as amount_original, f.currency_original, f.amount_aed::text as amount_aed,
             f.amount_aed_is_estimate, f.category_code, f.category_name, f.category_source, f.bank_code, f.account_code,
             f.account_nickname, f.card_code, f.card_last4, f.exclude_from_spend, f.notes, f.holding_code, f.holding_name
      from f
      order by case when $1->>'sort' = 'largest' then f.amount_aed end desc nulls last,
               f.txn_date desc, f.txn_at desc nulls last, f.txn_code desc
      limit least(greatest(coalesce(($1->>'limit')::int, 50), 1), 200) offset greatest(coalesce(($1->>'offset')::int, 0), 0)
    )
    select jsonb_build_object('total', (select count(*) from f), 'rows', coalesce((select jsonb_agg(to_jsonb(page)) from page), '[]'::jsonb))$q$::text;
  when 'get_transaction' then return query select false, $q$
    select jsonb_build_object(
      'transaction', to_jsonb(t),
      'related', coalesce((select jsonb_agg(to_jsonb(o)) from public.v_transactions o
                           where o.profile_code = $2 and o.txn_code <> t.txn_code
                             and (o.related_txn_code = t.txn_code or o.txn_code = t.related_txn_code)), '[]'::jsonb),
      'evidence', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'evidence_code', e.evidence_code, 'type', e.evidence_type, 'role', e.role, 'method', e.method,
                 'score', e.score, 'is_active', e.is_active, 'is_locked', e.is_locked,
                 'statement_line', case when l.line_code is not null then jsonb_build_object(
                   'stmt_code', l.stmt_code, 'statement_date', s.statement_date, 'txn_date', l.txn_date,
                   'posting_date', l.posting_date, 'description', l.description, 'amount_original', l.amount_original::text,
                   'currency_original', l.currency_original, 'amount_aed', l.amount_aed::text, 'fx_rate', l.fx_rate::text) end,
                 'sms', case when m.sms_code is not null then jsonb_build_object(
                   'received_at', m.received_at, 'event_at', m.event_at, 'kind', m.msg_kind, 'amount', m.amount::text,
                   'currency', m.currency, 'available_limit', m.available_limit::text) end)
               order by e.is_active desc, e.created_at)
        from public.transaction_evidence e
        left join public.statement_lines l on l.line_code = e.line_code
        left join public.statements s on s.stmt_code = l.stmt_code
        left join public.sms_messages m on m.sms_code = e.sms_code
        where e.txn_code = t.txn_code and e.profile_code = $2), '[]'::jsonb))
    from public.v_transactions t where t.txn_code = $1->>'txn_code' and t.profile_code = $2$q$::text;
  when 'get_transactions_summary' then return query select false, $q$
    select public.activity_selection_summary($2, null, coalesce($1->'filter', '{}'::jsonb))$q$::text;
  when 'get_day_totals' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.activity_day_totals($2, coalesce($1->'filter', '{}'::jsonb), (select array_agg(x::date) from jsonb_array_elements_text($1->'days') x)) r$q$::text;
  when 'get_spend_series' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.spend_series(p_profile_code => $2, p_from => ($1->>'from')::date, p_to => ($1->>'to')::date, p_grain => coalesce($1->>'grain', 'month'), p_group => coalesce($1->>'group_by', 'none'), p_top => ($1->>'top')::int, p_category_codes => (select array_agg(x) from jsonb_array_elements_text($1->'category_codes') x), p_bank_codes => (select array_agg(x) from jsonb_array_elements_text($1->'bank_codes') x), p_card_codes => (select array_agg(x) from jsonb_array_elements_text($1->'card_codes') x), p_q => $1->>'q', p_instruments => (select array_agg(x) from jsonb_array_elements_text($1->'instruments') x)) r$q$::text;
  when 'get_spend_breakdown' then return query select false, $q$
    select public.spend_breakdown(p_profile_code => $2, p_from => ($1->>'from')::date, p_to => ($1->>'to')::date, p_group_by => $1->>'group_by', p_top_n => coalesce(($1->>'top')::int, 10), p_category_codes => (select array_agg(x) from jsonb_array_elements_text($1->'category_codes') x), p_bank_codes => (select array_agg(x) from jsonb_array_elements_text($1->'bank_codes') x), p_card_codes => (select array_agg(x) from jsonb_array_elements_text($1->'card_codes') x), p_q => $1->>'q', p_instruments => (select array_agg(x) from jsonb_array_elements_text($1->'instruments') x))$q$::text;
  when 'get_category_breakdown' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.category_breakdown($2, ($1->>'from')::date, ($1->>'to')::date) r$q$::text;
  when 'get_top_merchants' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.merchant_leaderboard($2, ($1->>'from')::date, ($1->>'to')::date, least(coalesce(($1->>'limit')::int, 20), 200)) r$q$::text;
  when 'get_daily_spend' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.daily_spend($2, ($1->>'from')::date, ($1->>'to')::date) r$q$::text;
  when 'get_spend_by_hour_and_weekday' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.hour_weekday_pattern($2, ($1->>'from')::date, ($1->>'to')::date) r$q$::text;
  when 'get_foreign_spend' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.fx_spend($2, ($1->>'from')::date, ($1->>'to')::date) r$q$::text;
  when 'compare_years' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.yoy_compare($2, ($1->>'year')::int) r$q$::text;
  when 'list_unusual_transactions' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.anomalies($2, ($1->>'from')::date, ($1->>'to')::date) r$q$::text;
  when 'list_recurring' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.recurring_list($2) r$q$::text;
  when 'list_insights' then return query select false, $q$
    select coalesce(jsonb_agg(jsonb_build_object('insight_code', i.insight_code, 'kind', i.kind, 'severity', i.severity,
             'title', i.title, 'body', i.body, 'data', i.data, 'valid_until', i.valid_until, 'created_at', i.created_at)
             order by i.created_at desc), '[]'::jsonb)
    from public.insights i
    where i.profile_code = $2 and i.dismissed_at is null and (i.valid_until is null or i.valid_until >= public.dubai_date(now()))$q$::text;
  when 'get_budget_status' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.budget_status($2, ($1->>'month')::date, coalesce(($1->>'include_inactive')::boolean, false)) r$q$::text;
  when 'list_accounts' then return query select false, $q$
    select coalesce(jsonb_agg(jsonb_build_object(
             'account_code', a.account_code, 'bank_code', a.bank_code, 'kind', a.kind, 'product_name', a.product_name,
             'nickname', a.nickname, 'currency', a.currency, 'status', a.status, 'credit_limit', a.credit_limit::text,
             'cycle_close_day', a.cycle_close_day, 'account_ref', a.account_ref,
             'outstanding_aed', (select v.outstanding_aed::text from public.v_account_balances v where v.account_code = a.account_code),
             'balance', (select b.balance::text from public.v_bank_balances b where b.account_code = a.account_code),
             'cards', coalesce((select jsonb_agg(jsonb_build_object('card_code', c.card_code, 'last4', c.last4,
                        'is_supplementary', c.is_supplementary, 'status', c.status, 'wallet_name', c.wallet_name) order by c.last4)
                      from public.cards c where c.account_code = a.account_code and c.profile_code = $2), '[]'::jsonb))
             order by a.kind = 'credit_card' desc, a.bank_code, a.account_code), '[]'::jsonb)
    from public.accounts a where a.profile_code = $2$q$::text;
  when 'list_statements' then return query select false, $q$
    with s as (select * from public.statement_cycles($2, 5000)), n as (
      select * from s where ($1->>'account_code' is null or s.account_code = $1->>'account_code')
    )
    select jsonb_build_object('total', (select count(*) from n), 'rows', coalesce((select jsonb_agg(to_jsonb(p)) from (
      select * from n limit least(greatest(coalesce(($1->>'limit')::int, 24), 1), 200) offset greatest(coalesce(($1->>'offset')::int, 0), 0)) p), '[]'::jsonb))$q$::text;
  when 'get_statement' then return query select false, $q$
    select public.statement_detail($2, $1->>'stmt_code')$q$::text;
  when 'list_documents' then return query select false, $q$
    select jsonb_build_object(
      'counts', (select coalesce(jsonb_object_agg(x.parse_status, x.n), '{}'::jsonb)
                 from (select d.parse_status, count(*) n from public.documents d where d.profile_code = $2 group by 1) x),
      'rows', coalesce((select jsonb_agg(to_jsonb(p)) from (
        select d.doc_code, d.kind, d.bank_code, d.original_filename, d.source, d.parse_status, d.parse_attempts,
               d.parse_error_code, d.parse_error, d.parsed_at, d.created_at
        from public.documents d
        where d.profile_code = $2 and ($1->>'status' is null or d.parse_status = $1->>'status')
        order by d.created_at desc, d.doc_code desc
        limit least(greatest(coalesce(($1->>'limit')::int, 50), 1), 200) offset greatest(coalesce(($1->>'offset')::int, 0), 0)) p), '[]'::jsonb))$q$::text;
  when 'get_document_log' then return query select false, $q$
    select coalesce(jsonb_agg(jsonb_build_object('at', e.created_at, 'stage', e.stage, 'level', e.level, 'message', e.message)
             order by e.created_at), '[]'::jsonb)
    from public.document_events e where e.profile_code = $2 and e.doc_code = $1->>'doc_code'$q$::text;
  when 'get_ingestion_health' then return query select false, $q$
    select jsonb_build_object(
      'sms', (select jsonb_build_object('total', count(*), 'parsed', count(*) filter (where m.parse_status = 'parsed'),
                'unparsed', count(*) filter (where m.parse_status = 'unparsed'), 'last_received_at', max(m.received_at))
              from public.sms_messages m where m.profile_code = $2),
      'mailboxes', coalesce((select jsonb_agg(jsonb_build_object('provider', b.provider,
                'mailbox', regexp_replace(b.mailbox_email, '^(.).*(@.*)$', '\1•••\2'), 'enabled', b.enabled,
                'last_synced_at', b.last_synced_at)) from public.email_mailboxes b where b.profile_code = $2), '[]'::jsonb),
      'email_routes', coalesce((select jsonb_agg(jsonb_build_object('bank_code', r.bank_code, 'enabled', r.enabled) order by r.bank_code)
                from public.email_routes r where r.profile_code = $2), '[]'::jsonb),
      'broker_syncs', coalesce((select jsonb_agg(jsonb_build_object('provider', c.provider, 'last_synced_at', c.last_synced_at,
                'last_status', c.last_status)) from public.broker_connections c where c.profile_code = $2), '[]'::jsonb))$q$::text;
  when 'get_cash_position' then return query select false, $q$
    select public.cash_position($2)$q$::text;
  when 'get_cash_flow' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.cash_flow($2, ($1->>'from')::date, ($1->>'to')::date, $1->>'account_code') r$q$::text;
  when 'get_savings' then return query select false, $q$
    select public.cash_flow_savings($2, ($1->>'from')::date, ($1->>'to')::date, $1->>'account_code')$q$::text;
  when 'get_account_ledger' then return query select false, $q$
    select public.account_ledger($2, $1->>'account_code', ($1->>'from')::date, ($1->>'to')::date)$q$::text;
  when 'get_bank_balance_history' then return query select false, $q$
    select public.bank_balance_series($2, $1->>'account_code', ($1->>'from')::date, ($1->>'to')::date)$q$::text;
  when 'get_net_worth' then return query select false, $q$
    select public.net_worth($2)$q$::text;
  when 'get_net_worth_history' then return query select false, $q$
    select public.net_worth_series($2, coalesce(($1->>'months')::int, 12))$q$::text;
  when 'list_holdings' then return query select false, $q$
    select public.holdings_valuation($2)$q$::text;
  when 'get_holding' then return query select false, $q$
    select public.holding_detail($2, $1->>'holding_code')$q$::text;
  when 'get_holdings_history' then return query select false, $q$
    select public.holdings_value_series($2, ($1->>'from')::date, ($1->>'to')::date)$q$::text;
  when 'get_holding_returns' then return query select false, $q$
    select public.holding_returns($2, coalesce($1->>'period', 'all'))$q$::text;
  when 'get_metal_prices' then return query select false, $q$
    select public.metal_price_series($1->>'quote', ($1->>'from')::date, ($1->>'to')::date)$q$::text;
  when 'list_structured_notes' then return query select false, $q$
    select public.structured_notes_summary($2)$q$::text;
  when 'get_structured_note' then return query select false, $q$
    select public.structured_note_detail($2, $1->>'holding_code')$q$::text;
  when 'list_broker_accounts' then return query select false, $q$
    select public.broker_accounts_summary($2)$q$::text;
  when 'get_broker_portfolio' then return query select false, $q$
    select public.broker_portfolio($2, $1->>'account_code')$q$::text;
  when 'get_broker_position' then return query select false, $q$
    select public.broker_position_detail($2, $1->>'account_code', $1->>'isin')$q$::text;
  when 'get_india_overview' then return query select false, $q$
    select public.india_overview($2, coalesce($1->>'period', '90d'))$q$::text;
  when 'list_categories' then return query select false, $q$
    select coalesce(jsonb_agg(jsonb_build_object('category_code', c.category_code, 'name', c.name, 'kind', c.kind,
             'parent_code', c.parent_code, 'archived', c.archived_at is not null) order by c.sort_order, c.name), '[]'::jsonb)
    from public.categories c where c.profile_code = $2$q$::text;
  when 'list_rules' then return query select false, $q$
    select coalesce(jsonb_agg(jsonb_build_object('rule_code', r.rule_code, 'name', r.name, 'category_code', r.category_code,
             'match_type', r.match_type, 'pattern', r.pattern, 'priority', r.priority, 'conditions', r.conditions,
             'active', r.active, 'source', r.source) order by r.priority, r.created_at desc), '[]'::jsonb)
    from public.category_rules r where r.profile_code = $2$q$::text;
  when 'preview_rule' then return query select false, $q$
    select public.preview_rule($2, $1->>'match_type', $1->>'pattern', $1->>'category_code', coalesce($1->'conditions', '{}'::jsonb), coalesce(($1->>'priority')::int, 100), $1->>'rule_code')$q$::text;
  when 'search_merchants' then return query select false, $q$
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.merchant_search($2, coalesce($1->>'q', ''), greatest(coalesce(($1->>'offset')::int, 0), 0), least(greatest(coalesce(($1->>'limit')::int, 50), 1), 200)) r$q$::text;
  when 'get_merchant' then return query select false, $q$
    select public.merchant_context($2, $1->>'merchant_code') || jsonb_build_object('category', (
      select jsonb_build_object('category_code', x.category_code, 'source', x.source, 'confidence', x.confidence)
      from public.merchant_profile_category x where x.profile_code = $2 and x.merchant_code = $1->>'merchant_code'))$q$::text;
  when 'list_merchant_categories' then return query select false, $q$
    select coalesce(jsonb_agg(jsonb_build_object('merchant_code', x.merchant_code, 'merchant_name', m.display_name,
             'category_code', x.category_code, 'source', x.source, 'confidence', x.confidence) order by m.display_name), '[]'::jsonb)
    from public.merchant_profile_category x join public.merchants m on m.merchant_code = x.merchant_code
    where x.profile_code = $2 and ($1->>'source' is null or x.source = $1->>'source')$q$::text;
  when 'list_reviews' then return query select false, $q$
    with q as (
      select r.review_code, r.reason, r.subject_type, r.account_code, r.candidates, r.created_at
      from public.match_reviews r where r.profile_code = $2 and r.status = 'open'
      order by r.created_at desc, r.review_code desc
      limit least(greatest(coalesce(($1->>'limit')::int, 20), 1), 100) offset greatest(coalesce(($1->>'offset')::int, 0), 0)
    )
    select jsonb_build_object(
      'open_count', (select count(*) from public.match_reviews r where r.profile_code = $2 and r.status = 'open'),
      'rows', coalesce(jsonb_agg(to_jsonb(q) || jsonb_build_object('context', to_jsonb(c) - 'review_code') order by q.created_at desc), '[]'::jsonb))
    from q left join public.review_context($2, (select coalesce(array_agg(q2.review_code), '{}') from q q2)) c on c.review_code = q.review_code$q$::text;
  -- changes
  when 'set_transaction_category' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.set_transaction_category($1->>'txn_code', $1->>'category_code', coalesce(($1->>'apply_to_merchant')::boolean, false)))::text)$q$::text;
  when 'update_transaction' then return query select true, $q$
    with u as (update public.transactions x set notes = case when $1 ? 'notes' then nullif(btrim($1->>'notes'), '') else x.notes end, exclude_from_spend = case when $1 ? 'exclude_from_spend' then ($1->>'exclude_from_spend')::boolean else x.exclude_from_spend end
      where x.txn_code = $1->>'txn_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'txn_code', u.txn_code, 'notes', u.notes, 'exclude_from_spend', u.exclude_from_spend) from u$q$::text;
  when 'bulk_update_transactions' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.bulk_update_transactions($2, $1->'patch', (select array_agg(x) from jsonb_array_elements_text($1->'txn_codes') x), $1->'filter'))$q$::text;
  when 'update_account' then return query select true, $q$
    with u as (update public.accounts x set nickname = case when $1 ? 'nickname' then nullif(btrim($1->>'nickname'), '') else x.nickname end, credit_limit = case when $1 ? 'credit_limit' then ($1->>'credit_limit')::numeric else x.credit_limit end
      where x.account_code = $1->>'account_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'account_code', u.account_code, 'nickname', u.nickname, 'credit_limit', u.credit_limit) from u$q$::text;
  when 'update_card' then return query select true, $q$
    with u as (update public.cards x set wallet_name = case when $1 ? 'wallet_name' then nullif(btrim(regexp_replace($1->>'wallet_name', '\s+', ' ', 'g')), '') else x.wallet_name end
      where x.card_code = $1->>'card_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'card_code', u.card_code, 'wallet_name', u.wallet_name) from u$q$::text;
  when 'create_bank_account' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.create_bank_account($2, $1->>'bank_code', $1->>'kind', $1->>'last_digits', $1->>'nickname', coalesce($1->>'currency', 'AED')))$q$::text;
  when 'record_bank_balance' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.record_balance($2, $1->>'account_code', $1->>'balance', ($1->>'as_of')::timestamptz))$q$::text;
  when 'add_account_entry' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.add_account_entry($2, $1->>'account_code', $1->>'direction', $1->>'amount', ($1->>'entry_date')::date, $1->>'description'))$q$::text;
  when 'remove_account_entry' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.remove_account_entry($2, $1->>'entry_code'))::text)$q$::text;
  when 'create_category' then return query select true, $q$
    with u as (insert into public.categories (profile_code, name, kind, color_token, parent_code)
      values ($2, btrim($1->>'name'), $1->>'kind', $1->>'color_token', $1->>'parent_code') returning category_code)
    select jsonb_build_object('done', true, 'category_code', u.category_code) from u$q$::text;
  when 'update_category' then return query select true, $q$
    with u as (update public.categories x set
        name = case when $1 ? 'name' then btrim($1->>'name') else x.name end,
        kind = case when $1 ? 'kind' then $1->>'kind' else x.kind end,
        color_token = case when $1 ? 'color_token' then $1->>'color_token' else x.color_token end,
        parent_code = case when $1 ? 'parent_code' then $1->>'parent_code' else x.parent_code end,
        archived_at = case when $1 ? 'archived' then case when ($1->>'archived')::boolean then coalesce(x.archived_at, now()) end
                           else x.archived_at end
      where x.category_code = $1->>'category_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'category_code', u.category_code, 'name', u.name, 'archived', u.archived_at is not null) from u$q$::text;
  when 'create_rule' then return query select true, $q$
    with u as (insert into public.category_rules (profile_code, name, category_code, match_type, pattern, priority, conditions, active, source)
      values ($2, nullif(btrim($1->>'name'), ''), $1->>'category_code', $1->>'match_type', btrim($1->>'pattern'),
              coalesce(($1->>'priority')::int, 100), coalesce($1->'conditions', '{}'::jsonb), coalesce(($1->>'active')::boolean, true), 'user')
      returning rule_code)
    select jsonb_build_object('done', true, 'rule_code', u.rule_code) from u$q$::text;
  when 'update_rule' then return query select true, $q$
    with u as (update public.category_rules x set name = case when $1 ? 'name' then nullif(btrim($1->>'name'), '') else x.name end, category_code = case when $1 ? 'category_code' then $1->>'category_code' else x.category_code end, match_type = case when $1 ? 'match_type' then $1->>'match_type' else x.match_type end, pattern = case when $1 ? 'pattern' then btrim($1->>'pattern') else x.pattern end, priority = case when $1 ? 'priority' then ($1->>'priority')::int else x.priority end, conditions = case when $1 ? 'conditions' then $1->'conditions' else x.conditions end, active = case when $1 ? 'active' then ($1->>'active')::boolean else x.active end
      where x.rule_code = $1->>'rule_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'rule_code', u.rule_code, 'name', u.name, 'category_code', u.category_code, 'match_type', u.match_type, 'pattern', u.pattern, 'priority', u.priority, 'conditions', u.conditions, 'active', u.active) from u$q$::text;
  when 'delete_rule' then return query select true, $q$
    with u as (delete from public.category_rules x where x.rule_code = $1->>'rule_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'deleted', to_jsonb(u) - 'pattern_upper') from u$q$::text;
  when 'set_merchant_category' then return query select true, $q$
    with u as (insert into public.merchant_profile_category (profile_code, merchant_code, category_code, source, confidence, model)
      select $2, m.merchant_code, $1->>'category_code', 'manual', null, null
      from public.merchants m where m.merchant_code = $1->>'merchant_code'
      on conflict (profile_code, merchant_code) do update
        set category_code = excluded.category_code, source = 'manual', confidence = null, model = null
      returning merchant_code, category_code)
    select jsonb_build_object('done', true, 'merchant_code', u.merchant_code, 'category_code', u.category_code) from u$q$::text;
  when 'clear_merchant_category' then return query select true, $q$
    with u as (delete from public.merchant_profile_category x
      where x.profile_code = $2 and x.merchant_code = $1->>'merchant_code' returning x.*)
    select jsonb_build_object('done', true, 'merchant_code', u.merchant_code, 'was', u.category_code) from u$q$::text;
  when 'reject_merchant_suggestion' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.reject_merchant_suggestion($2, $1->>'merchant_code'))::text)$q$::text;
  when 'create_budget' then return query select true, $q$
    with u as (insert into public.budgets (profile_code, category_code, account_code, amount_aed, effective_from, effective_to)
      values ($2, $1->>'category_code', $1->>'account_code', ($1->>'amount_aed')::numeric, ($1->>'effective_from')::date, ($1->>'effective_to')::date)
      returning budget_code)
    select jsonb_build_object('done', true, 'budget_code', u.budget_code) from u$q$::text;
  when 'update_budget' then return query select true, $q$
    with u as (update public.budgets x set category_code = case when $1 ? 'category_code' then $1->>'category_code' else x.category_code end, account_code = case when $1 ? 'account_code' then $1->>'account_code' else x.account_code end, amount_aed = case when $1 ? 'amount_aed' then ($1->>'amount_aed')::numeric else x.amount_aed end, effective_from = case when $1 ? 'effective_from' then ($1->>'effective_from')::date else x.effective_from end, effective_to = case when $1 ? 'effective_to' then ($1->>'effective_to')::date else x.effective_to end
      where x.budget_code = $1->>'budget_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'budget_code', u.budget_code, 'category_code', u.category_code, 'account_code', u.account_code, 'amount_aed', u.amount_aed, 'effective_from', u.effective_from, 'effective_to', u.effective_to) from u$q$::text;
  when 'delete_budget' then return query select true, $q$
    with u as (delete from public.budgets x where x.budget_code = $1->>'budget_code' and x.profile_code = $2 returning x.*)
    select jsonb_build_object('done', true, 'deleted', to_jsonb(u)) from u$q$::text;
  when 'dismiss_insight' then return query select true, $q$
    with u as (update public.insights x set dismissed_at = now()
      where x.insight_code = $1->>'insight_code' and x.profile_code = $2 returning x.insight_code)
    select jsonb_build_object('done', true, 'insight_code', u.insight_code) from u$q$::text;
  when 'dismiss_unusual_transaction' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.dismiss_anomaly($2, $1->>'txn_code'))::text)$q$::text;
  when 'save_holding' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.save_holding(p_profile_code => $2, p_name => $1->>'name', p_metal => $1->>'metal', p_grams => $1->>'grams',
      p_karat => ($1->>'karat')::int, p_purity => $1->>'purity', p_cost_aed => $1->>'cost_aed', p_acquired_on => ($1->>'acquired_on')::date,
      p_notes => $1->>'notes', p_holding_code => $1->>'holding_code', p_fineness => ($1->>'fineness')::int, p_form => $1->>'form',
      p_kind => $1->>'kind', p_currency => $1->>'currency', p_institution => $1->>'institution', p_units => $1->>'units',
      p_symbol => $1->>'symbol', p_principal => $1->>'principal', p_rate_pct => $1->>'rate_pct', p_maturity_on => ($1->>'maturity_on')::date,
      p_link_pattern => $1->>'link_pattern', p_link_exact => ($1->>'link_exact')::boolean))$q$::text;
  when 'close_holding' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.close_holding($2, $1->>'holding_code'))::text)$q$::text;
  when 'record_holding_value' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.record_holding_value($2, $1->>'holding_code', $1->>'value', $1->>'unit_price', ($1->>'as_of')::date))$q$::text;
  when 'add_holding_flow' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.add_holding_flow($2, $1->>'holding_code', $1->>'kind', ($1->>'flow_date')::date, $1->>'amount', $1->>'amount_aed', $1->>'notes'))$q$::text;
  when 'remove_holding_flow' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.remove_holding_flow($2, $1->>'flow_code'))::text)$q$::text;
  when 'link_transaction_to_holding' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.link_transaction($2, $1->>'txn_code', $1->>'holding_code', $1->>'kind'))$q$::text;
  when 'track_account_as_investment' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.track_account_as_investment($2, $1->>'account_code', $1->>'rate_pct', $1->>'name'))$q$::text;
  when 'cancel_structured_note' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.cancel_structured_note($2, $1->>'holding_code'))::text)$q$::text;
  when 'resolve_review' then return query select true, $q$
    select public.resolve_review($1->>'review_code', $1->'action')$q$::text;
  when 'retry_unreadable_sms' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.retry_sms_fallback($1->>'review_code'))::text)$q$::text;
  when 'decide_sms_format' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', (public.set_sms_template_active($1->>'template_code', ($1->>'accept')::boolean))::text)$q$::text;
  when 'retry_documents' then return query select true, $q$
    select jsonb_build_object('done', true, 'result', public.requeue_documents($2, (select array_agg(x) from jsonb_array_elements_text($1->'doc_codes') x)))$q$::text;
  when 'rename_ledger' then return query select true, $q$
    with u as (update public.profiles x set name = btrim($1->>'name') where x.profile_code = $2 returning x.name)
    select jsonb_build_object('done', true, 'name', u.name) from u$q$::text;
  else return;
  end case;
end;
$fn$;

create or replace function private.mcp_tool_names()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['get_overview',
               'get_filter_options',
               'list_transactions',
               'get_transaction',
               'get_transactions_summary',
               'get_day_totals',
               'get_spend_series',
               'get_spend_breakdown',
               'get_category_breakdown',
               'get_top_merchants',
               'get_daily_spend',
               'get_spend_by_hour_and_weekday',
               'get_foreign_spend',
               'compare_years',
               'list_unusual_transactions',
               'list_recurring',
               'list_insights',
               'get_budget_status',
               'list_accounts',
               'list_statements',
               'get_statement',
               'list_documents',
               'get_document_log',
               'get_ingestion_health',
               'get_cash_position',
               'get_cash_flow',
               'get_savings',
               'get_account_ledger',
               'get_bank_balance_history',
               'get_net_worth',
               'get_net_worth_history',
               'list_holdings',
               'get_holding',
               'get_holdings_history',
               'get_holding_returns',
               'get_metal_prices',
               'list_structured_notes',
               'get_structured_note',
               'list_broker_accounts',
               'get_broker_portfolio',
               'get_broker_position',
               'get_india_overview',
               'list_categories',
               'list_rules',
               'preview_rule',
               'search_merchants',
               'get_merchant',
               'list_merchant_categories',
               'list_reviews',
               'set_transaction_category',
               'update_transaction',
               'bulk_update_transactions',
               'update_account',
               'update_card',
               'create_bank_account',
               'record_bank_balance',
               'add_account_entry',
               'remove_account_entry',
               'create_category',
               'update_category',
               'create_rule',
               'update_rule',
               'delete_rule',
               'set_merchant_category',
               'clear_merchant_category',
               'reject_merchant_suggestion',
               'create_budget',
               'update_budget',
               'delete_budget',
               'dismiss_insight',
               'dismiss_unusual_transaction',
               'save_holding',
               'close_holding',
               'record_holding_value',
               'add_holding_flow',
               'remove_holding_flow',
               'link_transaction_to_holding',
               'track_account_as_investment',
               'cancel_structured_note',
               'resolve_review',
               'retry_unreadable_sms',
               'decide_sms_format',
               'retry_documents',
               'rename_ledger']
$$;

-- ── running one ─────────────────────────────────────────────────────────────
-- Who this token is, for `initialize`, `tools/list` and the whoami tool. Null when it isn't valid.
create or replace function public.mcp_session(p_access_hash text, p_resource text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.mcp_connections%rowtype;
begin
  perform private.assert_service_role();
  c := private.mcp_resolve(p_access_hash, p_resource);
  if c.connection_code is null then
    return null;
  end if;
  return (select jsonb_build_object(
            'connection_code', c.connection_code, 'app', c.client_name, 'email', u.email, 'ledger', p.name,
            'role', m.role, 'can_write', c.can_write, 'connected_at', c.created_at, 'expires_at', c.expires_at)
          from auth.users u, public.profiles p, public.profile_members m
          where u.id = c.user_id and p.profile_code = c.profile_code
            and m.profile_code = c.profile_code and m.user_id = c.user_id);
end;
$$;

-- Records the call and says whether it may run: {call_code} or {error, message} or {replay}.
create or replace function private.mcp_begin_call(c private.mcp_connections, p_tool text, p_is_write boolean, p_args jsonb, p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  k private.mcp_calls%rowtype;
begin
  if (select count(*) from private.mcp_calls x
      where x.connection_code = c.connection_code and x.at > now() - interval '1 minute') >= 120
     or (p_is_write and (select count(*) from private.mcp_calls x
         where x.connection_code = c.connection_code and x.is_write and x.at > now() - interval '1 minute') >= 40) then
    return jsonb_build_object('error', 'RATE_LIMITED', 'message', 'Too many calls in a minute. Wait a little, then go on.');
  end if;
  insert into private.mcp_calls (connection_code, tool, is_write, args, idempotency_key)
  values (c.connection_code, p_tool, p_is_write, case when p_is_write then private.mcp_mask(p_args) end,
          case when p_is_write then p_key end)
  on conflict (connection_code, idempotency_key) where idempotency_key is not null do nothing
  returning call_code into v_code;
  if v_code is null then
    select * into k from private.mcp_calls x where x.connection_code = c.connection_code and x.idempotency_key = p_key;
    if k.tool <> p_tool or k.args is distinct from private.mcp_mask(p_args) then
      return jsonb_build_object('error', 'IDEMPOTENCY_KEY_REUSED', 'message', 'That idempotency_key was used for a different change. Use a new one.');
    end if;
    return jsonb_build_object('replay', jsonb_build_object('done', true, 'already_applied_at', k.at));
  end if;
  return jsonb_build_object('call_code', v_code);
end;
$$;

create or replace function private.mcp_end_call(p_call_code text, p_error_code text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.mcp_calls
  set outcome = case when p_error_code is null then 'ok' else 'error' end, error_code = p_error_code,
      duration_ms = extract(epoch from clock_timestamp() - at) * 1000,
      -- A change that failed did nothing: the same key may try again.
      idempotency_key = case when p_error_code is null then idempotency_key end
  where call_code = p_call_code
$$;

-- SECURITY INVOKER on purpose: it must be able to step down to `authenticated`, which a definer function can't.
create or replace function public.mcp_call(
  p_access_hash text, p_resource text, p_tool text, p_args jsonb default '{}'::jsonb, p_idempotency_key text default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  c private.mcp_connections%rowtype;
  o record;
  v_begin jsonb;
  v_out jsonb;
  v_state text;
  v_message text;
  v_role text := private.caller_role();
  v_claims text := coalesce(current_setting('request.jwt.claims', true), '');
  v_sub text := coalesce(current_setting('request.jwt.claim.sub', true), '');
begin
  perform private.assert_service_role();
  c := private.mcp_resolve(p_access_hash, p_resource);
  if c.connection_code is null then
    return jsonb_build_object('error', 'UNAUTHORIZED', 'message', 'This connection has ended. Connect again.');
  end if;
  select * into o from private.mcp_operation(p_tool);
  if o.query is null or jsonb_typeof(coalesce(p_args, '{}'::jsonb)) <> 'object' then
    return jsonb_build_object('error', 'UNKNOWN_TOOL', 'message', 'No such tool.');
  end if;
  if o.is_write and not c.can_write then
    return jsonb_build_object('error', 'READ_ONLY', 'message',
      'This connection is read only. To allow changes, connect again and tick "Allow changes".');
  end if;
  v_begin := private.mcp_begin_call(c, p_tool, o.is_write, coalesce(p_args, '{}'::jsonb), p_idempotency_key);
  if v_begin ? 'error' then
    return v_begin;
  elsif v_begin ? 'replay' then
    return jsonb_build_object('result', v_begin->'replay');
  end if;

  begin
    perform set_config('request.jwt.claims', jsonb_build_object(
              'sub', c.user_id, 'role', 'authenticated', 'aud', 'authenticated', 'mcp_connection', c.connection_code,
              'mcp_profile', c.profile_code, 'mcp_write', (o.is_write and c.can_write))::text, true),
            set_config('request.jwt.claim.sub', c.user_id::text, true),
            set_config('role', 'authenticated', true);
    if not o.is_write then
      perform set_config('transaction_read_only', 'on', true);  -- until this block ends
    end if;
    execute o.query into v_out using coalesce(p_args, '{}'::jsonb), c.profile_code;
    if v_out is null then
      raise exception 'nothing in this ledger has that code' using errcode = 'P0002';
    end if;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform set_config('role', v_role, true);
  perform set_config('request.jwt.claims', v_claims, true), set_config('request.jwt.claim.sub', v_sub, true);

  perform private.mcp_end_call(v_begin->>'call_code', v_state);
  if v_state is not null then
    return case
      -- Raised on purpose by our own functions, or about the value that was sent.
      when v_state in ('22023', '42501', 'P0002', '22P02', '22007', '22008', '22003') then
        jsonb_build_object('error', case v_state when '42501' then 'FORBIDDEN' when 'P0002' then 'NOT_FOUND' else 'INVALID' end,
                           'message', private.mcp_mask_text(v_message))
      when v_state = '23505' then jsonb_build_object('error', 'CONFLICT', 'message', 'That already exists.')
      when v_state = '23503' then jsonb_build_object('error', 'INVALID', 'message', 'A code in the request does not exist in this ledger.')
      when v_state in ('23514', '23502', '2201B') then jsonb_build_object('error', 'INVALID', 'message', 'A value is missing or out of the allowed range.')
      else jsonb_build_object('error', 'INTERNAL', 'message', 'Something went wrong. Nothing was changed.', 'sqlstate', v_state)
    end;
  end if;
  return jsonb_build_object('result', private.mcp_mask(v_out));
end;
$$;
