-- A re-parse re-reads the lines it keeps (20261121142038_reparse_refreshes_kept_lines): a parser
-- fix to a line's kind or card reaches a statement already ingested. The line keeps its code
-- and evidence; its transaction is re-derived.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table k (name text primary key, v text);
grant all on k to authenticated;
create function pg_temp.v(p text) returns text language sql as $$ select v from k where name = p $$;
create function pg_temp.set(p text, val text) returns text language sql as $$
  insert into k values (p, val) on conflict (name) do update set v = excluded.v returning v $$;
-- One statement of the account's card 9221 with two lines; p_kind and p_card are what the
-- parser reads for the second line.
create function pg_temp.payload(p_kind text, p_card text) returns jsonb language sql as $$
  select jsonb_build_object(
    'contract_version', 1, 'parser_version', 'test', 'bank_code', 'SIB', 'document_kind', 'statement_pdf',
    'statements', jsonb_build_array(jsonb_build_object(
      'kind', 'statement', 'bank_code', 'SIB', 'statement_reference', 'T86', 'reference_source', 'fallback',
      'statement_date', '2026-03-14', 'period_start', '2026-02-15', 'period_end', '2026-03-14',
      'due_date', '2026-04-08', 'primary_card_last4', '9221', 'card_holder', 'ALICE SAMPLE',
      'card_type', 'Sample Card', 'totals', jsonb_build_object('closing_balance', '75.00'),
      'warnings', '[]'::jsonb, 'metadata', '{}'::jsonb,
      'lines', jsonb_build_array(
        jsonb_build_object('line_no', 1, 'txn_date', '2026-03-01', 'txn_time', null, 'posting_date', '2026-03-01',
          'description_raw', 'SAMPLE MART', 'merchant_normalized', 'SAMPLE MART', 'amount_original', '175.00',
          'currency_original', 'AED', 'amount_aed', '175.00', 'fx_rate', null, 'direction', 'debit',
          'kind', 'purchase', 'country_code', 'AE', 'card_last4', '9221', 'card_holder', null,
          'legacy_fingerprint', null),
        jsonb_build_object('line_no', 2, 'txn_date', '2026-03-05', 'txn_time', null, 'posting_date', '2026-03-05',
          'description_raw', 'PAYMENT-RECEIVED, THANK YOU', 'merchant_normalized', 'PAYMENT-RECEIVED, THANK YOU',
          'amount_original', '100.00', 'currency_original', 'AED', 'amount_aed', '100.00', 'fx_rate', null,
          'direction', 'credit', 'kind', p_kind, 'country_code', null, 'card_last4', p_card,
          'card_holder', case when p_card <> '9221' then 'BOB SAMPLE' end, 'legacy_fingerprint', null)))))
$$;
create function pg_temp.line() returns table (line_code text, kind text, card_last4 text, card_code text, txn_kind text, txn_card text)
language sql as $$
  select l.line_code, l.kind, l.card_last4, l.card_code, t.kind, t.card_code
  from public.statement_lines l
  join public.transaction_evidence e on e.line_code = l.line_code and e.is_active
  join public.transactions t on t.txn_code = e.txn_code
  where l.profile_code = pg_temp.v('p') and l.is_current and l.line_no = 2 $$;

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        't86-' || gen_random_uuid() || '@test.dev', '{}', '{}', now(), now());
select pg_temp.set('uid', (select id::text from auth.users where email like 't86-%' order by created_at desc limit 1));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v('uid'), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.set('p', public.create_profile('t86-' || left(pg_temp.v('uid'), 8), 'Reparse'));
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.accounts (profile_code, bank_code, nickname, account_ref, cycle_close_day)
values (pg_temp.v('p'), 'SIB', 'Sample Card', '9222', 14)
returning pg_temp.set('acct', account_code);
insert into public.cards (profile_code, account_code, bank_code, last4)
values (pg_temp.v('p'), pg_temp.v('acct'), 'SIB', '9221')
returning pg_temp.set('card_main', card_code);
insert into public.documents (profile_code, storage_path, original_filename, sha256, size_bytes, source)
values (pg_temp.v('p'), 'x/' || gen_random_uuid(), 'statement.pdf', encode(sha256(gen_random_uuid()::text::bytea), 'hex'), 100, 'upload')
returning pg_temp.set('doc', doc_code);

-- First parse: an older parser read the payment as a refund on the main card.
select lives_ok($$ select public.ingest_parsed_document(pg_temp.v('doc'), pg_temp.payload('refund', '9221')) $$,
                'first parse');
select pg_temp.set('line', (select line_code from pg_temp.line()));
select pg_temp.set('txn', (select e.txn_code from public.transaction_evidence e where e.line_code = pg_temp.v('line') and e.is_active));
select results_eq($$ select kind, card_last4, card_code, txn_kind, txn_card from pg_temp.line() $$,
                  $$ values ('refund', '9221', pg_temp.v('card_main'), 'refund', pg_temp.v('card_main')) $$,
                  'the first parse files the line as a refund on the main card');

-- Re-parse with the fixed parser: a payment, on the supplementary card 9223.
select lives_ok($$ select public.ingest_parsed_document(pg_temp.v('doc'), pg_temp.payload('payment', '9223')) $$,
                're-parse');
select pg_temp.set('card_supp', (select card_code from public.cards where profile_code = pg_temp.v('p') and last4 = '9223'));
select ok(pg_temp.v('card_supp') is not null, 'the supplementary card exists');
select results_eq($$ select line_code, kind, card_last4, card_code, txn_kind, txn_card from pg_temp.line() $$,
                  $$ values (pg_temp.v('line'), 'payment', '9223', pg_temp.v('card_supp'), 'payment', pg_temp.v('card_supp')) $$,
                  'the kept line takes the new kind and card, and so does its transaction');
select is((select e.txn_code from public.transaction_evidence e where e.line_code = pg_temp.v('line') and e.is_active),
          pg_temp.v('txn'), 'the line keeps its transaction');
select is((select count(*)::int from public.statement_lines where profile_code = pg_temp.v('p')), 2,
          'no line was added or superseded');
select is((select count(*)::int from public.transactions where profile_code = pg_temp.v('p')), 2,
          'no transaction was added');

-- A re-parse that reads nothing new changes nothing.
select pg_temp.set('updated', (select updated_at::text from public.transactions where txn_code = pg_temp.v('txn')));
select lives_ok($$ select public.ingest_parsed_document(pg_temp.v('doc'), pg_temp.payload('payment', '9223')) $$,
                'same parse again');
select results_eq($$ select line_code, kind, card_last4 from pg_temp.line() $$,
                  $$ values (pg_temp.v('line'), 'payment', '9223') $$, 'still the same line');

-- A card the owner merged into another stays merged when a re-parse re-reads the line.
select lives_ok($$ select private.merge_cards(pg_temp.v('p'), pg_temp.v('card_main'), pg_temp.v('card_supp')) $$,
                'merge the supplementary card into the main card');
select lives_ok($$ select public.ingest_parsed_document(pg_temp.v('doc'),
                     jsonb_set(pg_temp.payload('payment', '9223'), '{statements,0,lines,1,country_code}', '"AE"')) $$,
                'a re-parse that reads a new country');
select results_eq($$ select l.country_code, l.card_last4, l.card_code from public.statement_lines l where l.line_code = pg_temp.v('line') $$,
                  $$ values ('AE', '9223', pg_temp.v('card_main')) $$,
                  'the line takes the new country and keeps the card it was merged into');

select * from finish();
rollback;
