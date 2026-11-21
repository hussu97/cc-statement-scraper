-- An SMS statement and the statement PDF of the same cycle are one statement
-- (20261121113539_sms_statement_adopted_by_pdf): Wio's due-today SMS makes the month-end
-- statement, its PDF runs to the 1st and is dated the 1st. Whichever comes first, the cycle
-- ends with one statement, the PDF's, and no period_overlap review.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table k (name text primary key, v text);
grant all on k to authenticated;
create function pg_temp.v(p text) returns text language sql as $$ select v from k where name = p $$;
create function pg_temp.set(p text, val text) returns text language sql as $$
  insert into k values (p, val) on conflict (name) do update set v = excluded.v returning v $$;
create function pg_temp.sms(p_body text, p_at timestamptz) returns jsonb language sql as $$
  select public.ingest_sms(pg_temp.v('p'), jsonb_build_array(jsonb_build_object(
    'client_msg_id', gen_random_uuid(), 'received_at', p_at, 'sender', 'WioPersonal', 'body', p_body))) -> 0
$$;
create function pg_temp.at(p_day date, p_time time) returns timestamptz language sql as $$
  select (p_day + p_time) at time zone 'Asia/Dubai' $$;
-- A statement PDF for card p_card: dated p_end, period (p_start, p_end], one purchase line.
create function pg_temp.pdf(p_card text, p_start date, p_end date, p_amount numeric) returns text
language plpgsql as $$
declare v_doc text;
begin
  insert into public.documents (profile_code, storage_path, original_filename, sha256, size_bytes, source)
  values (pg_temp.v('p'), 'x/' || gen_random_uuid(), 'wio-credit.pdf',
          encode(sha256(gen_random_uuid()::text::bytea), 'hex'), 100, 'upload')
  returning doc_code into v_doc;
  perform public.ingest_parsed_document(v_doc, jsonb_build_object(
    'contract_version', 1, 'parser_version', 'test', 'bank_code', 'WIO', 'document_kind', 'statement_pdf',
    'statements', jsonb_build_array(jsonb_build_object(
      'kind', 'statement', 'bank_code', 'WIO', 'statement_reference', 'T85-' || v_doc,
      'reference_source', 'fallback', 'statement_date', p_end, 'period_start', p_start, 'period_end', p_end,
      'due_date', p_end, 'primary_card_last4', p_card, 'card_holder', 'TEST', 'card_type', 'Wio Credit',
      'totals', jsonb_build_object('closing_balance', '1000.00'), 'warnings', '[]'::jsonb, 'metadata', '{}'::jsonb,
      'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'txn_date', p_end - 5, 'txn_time', null,
        'posting_date', p_end - 5, 'description_raw', 'SAMPLE MART', 'merchant_normalized', 'SAMPLE MART',
        'amount_original', p_amount::text, 'currency_original', 'AED', 'amount_aed', p_amount::text,
        'fx_rate', null, 'direction', 'debit', 'kind', 'purchase', 'country_code', 'AE',
        'card_last4', p_card, 'card_holder', null, 'legacy_fingerprint', null))))));
  return v_doc;
end $$;
create function pg_temp.stmts(p_account text) returns table (statement_date date, doc_code text, sms boolean)
language sql as $$
  select st.statement_date, st.doc_code, st.sms_code is not null from public.statements st
  where st.profile_code = pg_temp.v('p') and st.account_code = pg_temp.v(p_account)
    and st.kind = 'statement' and st.status = 'active'
  order by st.statement_date $$;

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        't85-' || gen_random_uuid() || '@test.dev', '{}', '{}', now(), now());
select pg_temp.set('uid', (select id::text from auth.users where email like 't85-%' order by created_at desc limit 1));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v('uid'), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.set('p', public.create_profile('t85-' || left(pg_temp.v('uid'), 8), 'Wio'));
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.accounts (profile_code, bank_code, nickname, account_ref, cycle_close_day)
values (pg_temp.v('p'), 'WIO', 'Wio Credit', '9214', 31)
returning pg_temp.set('credit', account_code);
insert into public.cards (profile_code, account_code, bank_code, last4) values (pg_temp.v('p'), pg_temp.v('credit'), 'WIO', '9207');

-- Two cycles: A (two months back) and B (last month). Each closes on its last day, is due and
-- printed on the 1st after it, and its PDF runs from the 1st of the cycle's month.
select pg_temp.set('due_b', date_trunc('month', public.dubai_date(now()))::date::text);
select pg_temp.set('close_b', (pg_temp.v('due_b')::date - 1)::text);
select pg_temp.set('due_a', date_trunc('month', pg_temp.v('close_b')::date)::date::text);
select pg_temp.set('close_a', (pg_temp.v('due_a')::date - 1)::text);
select pg_temp.set('due_sms', 'Your credit payment is due today. Statement amount: AED 1,000. Auto-pay will be processed at 9:00 PM tonight. You can adjust the repayment amount in the app before then.');

-- ── cycle A: the PDF first, then the SMS ────────────────────────────────────
select pg_temp.set('doc_a', pg_temp.pdf('9207', date_trunc('month', pg_temp.v('close_a')::date)::date, pg_temp.v('due_a')::date, 210));
select is(pg_temp.sms(pg_temp.v('due_sms'), pg_temp.at(pg_temp.v('due_a')::date, '09:00'))->>'status', 'statement_exists',
          'a due-today SMS for a cycle the PDF already has makes no statement');
select results_eq(
  $$ select * from pg_temp.stmts('credit') $$,
  $$ values (pg_temp.v('due_a')::date, pg_temp.v('doc_a'), false) $$,
  'cycle A has one statement, the PDF''s');
select is((select parsed_fields->>'stmt_code' from public.sms_messages
           where profile_code = pg_temp.v('p') and (received_at at time zone 'Asia/Dubai')::date = pg_temp.v('due_a')::date),
          (select stmt_code from public.statements where doc_code = pg_temp.v('doc_a')),
          'the SMS links to the PDF''s statement');

-- ── cycle B: the SMS first, then the PDF ────────────────────────────────────
select is(pg_temp.sms(pg_temp.v('due_sms'), pg_temp.at(pg_temp.v('due_b')::date, '09:00'))->>'status', 'statement',
          'the due-today SMS makes the month-end statement');
select pg_temp.set('sms_stmt', (select stmt_code from public.statements
                                where account_code = pg_temp.v('credit') and statement_date = pg_temp.v('close_b')::date));
select ok(pg_temp.v('sms_stmt') is not null, 'dated the close, the last day of the month');

select pg_temp.set('doc_b', pg_temp.pdf('9207', pg_temp.v('due_a')::date, pg_temp.v('due_b')::date, 320));
select results_eq(
  $$ select * from pg_temp.stmts('credit') $$,
  $$ values (pg_temp.v('due_a')::date, pg_temp.v('doc_a'), false),
            (pg_temp.v('due_b')::date, pg_temp.v('doc_b'), true) $$,
  'the PDF dated the 1st takes the SMS statement over: one statement for cycle B, not two');
select results_eq(
  $$ select stmt_code, period_start, period_end, closing_balance from public.statements where doc_code = pg_temp.v('doc_b') $$,
  $$ values (pg_temp.v('sms_stmt'), pg_temp.v('due_a')::date, pg_temp.v('due_b')::date, 1000.00::numeric) $$,
  'it keeps its code and takes the PDF''s period and header');
select is((select count(*)::int from public.statement_lines l join public.statements st using (stmt_code)
           where st.doc_code = pg_temp.v('doc_b') and l.is_current), 1, 'with the PDF''s line');
select is((select count(*)::int from public.match_reviews
           where profile_code = pg_temp.v('p') and reason = 'period_overlap'), 0, 'and no period_overlap review');
select is(pg_temp.sms(pg_temp.v('due_sms'), pg_temp.at(pg_temp.v('due_b')::date, '15:00'))->>'status', 'statement_exists',
          'a later due-today SMS for cycle B makes no statement either');

-- ── a PDF of the next cycle does not take a closed cycle over ───────────────
-- (A second profile, so the SMS has one Wio Credit to land on.)
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v('uid'), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.set('p', public.create_profile('t85b-' || left(pg_temp.v('uid'), 8), 'Wio 2'));
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.accounts (profile_code, bank_code, nickname, account_ref, cycle_close_day)
values (pg_temp.v('p'), 'WIO', 'Wio Credit', '9215', 31)
returning pg_temp.set('other', account_code);
insert into public.cards (profile_code, account_code, bank_code, last4) values (pg_temp.v('p'), pg_temp.v('other'), 'WIO', '9208');
select is(pg_temp.sms('Your credit payment is due today. Statement amount: AED 2,000. Auto-pay will be processed at 9:00 PM tonight. You can adjust the repayment amount in the app before then.',
                      pg_temp.at(pg_temp.v('due_b')::date, '10:00'))->>'status', 'statement',
          'the SMS makes its month-end statement');
select pg_temp.set('doc_next', pg_temp.pdf('9208', pg_temp.v('close_b')::date, pg_temp.v('close_b')::date + 30, 430));
select results_eq(
  $$ select * from pg_temp.stmts('other') $$,
  $$ values (pg_temp.v('close_b')::date, null::text, true),
            (pg_temp.v('close_b')::date + 30, pg_temp.v('doc_next'), false) $$,
  'a PDF whose period starts on the SMS statement''s date leaves it alone (start exclusive)');

select * from finish();
rollback;
