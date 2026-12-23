-- A history row the bank rewords between two exports stays one transaction
-- (20261223074702_history_rows_reworded_by_the_bank), and two real purchases stay two.
-- Runs on a non-empty DB: every assertion is scoped to this run's profile. Each scenario has its
-- own card, so its own account.
begin;
create extension if not exists pgtap with schema extensions;
set local client_min_messages = warning;
select no_plan();
set local ledger.test_today = '2026-03-28';

create temp table k (name text primary key, v text);
grant all on k to authenticated;
create function pg_temp.v(p text) returns text language sql as $$ select v from k where name = p $$;
create function pg_temp.set(p text, val text) returns text language sql as $$
  insert into k values (p, val) on conflict (name) do update set v = excluded.v returning v $$;
-- One export of the cycle closing 14 March: p_rows is [[date, desc, amount], …].
create function pg_temp.export(p_rows jsonb, p_last4 text) returns jsonb language sql as $$
  select jsonb_build_object('contract_version', 1, 'parser_version', 'test', 'bank_code', 'SIB',
    'document_kind', 'history_pdf',
    'statements', jsonb_build_array(jsonb_build_object(
      'kind', 'history_extract', 'bank_code', 'SIB', 'statement_reference', null, 'reference_source', null,
      'statement_date', '2026-03-14', 'period_start', '2026-02-15', 'period_end', '2026-03-14',
      'due_date', null, 'primary_card_last4', p_last4, 'card_holder', 'ALICE SAMPLE', 'card_type', 'Sample Card',
      'totals', '{}'::jsonb, 'warnings', '[]'::jsonb, 'metadata', '{}'::jsonb,
      'lines', (select jsonb_agg(jsonb_build_object('line_no', o, 'txn_date', x->>0, 'txn_time', null,
                  'posting_date', x->>0, 'description_raw', x->>1, 'merchant_normalized', upper(x->>1),
                  'amount_original', x->>2, 'currency_original', 'AED', 'amount_aed', x->>2, 'fx_rate', null,
                  'direction', 'debit', 'kind', 'purchase', 'country_code', 'AE', 'card_last4', p_last4,
                  'card_holder', null, 'legacy_fingerprint', null) order by o)
                from jsonb_array_elements(p_rows) with ordinality as t(x, o)))))
$$;
create function pg_temp.new_doc(p_at timestamptz) returns text language sql as $$
  insert into public.documents (profile_code, storage_path, original_filename, sha256, size_bytes, source, created_at)
  values (pg_temp.v('p'), 'x/' || gen_random_uuid(), 'history.pdf',
          encode(sha256(gen_random_uuid()::text::bytea), 'hex'), 100, 'upload', p_at)
  returning doc_code $$;
create function pg_temp.ingest(p_doc text, p_rows jsonb, p_last4 text) returns jsonb language sql as $$
  select public.ingest_parsed_document(pg_temp.v(p_doc), pg_temp.export(p_rows, p_last4))->'statements'->0 $$;
create function pg_temp.sms(p_last4 text, p_time text) returns text language sql as $$
  select public.ingest_sms(pg_temp.v('p'), jsonb_build_array(jsonb_build_object(
    'client_msg_id', gen_random_uuid(), 'received_at', ('2026-03-09 ' || p_time || '+04')::timestamptz, 'sender', 'SIB',
    'body', 'A txn on your Covered Card XXXX' || p_last4 || ' at Sample Grill House Co for AED 64.25 on 09-03-2026 '
            || p_time || ' is approved. Your available balance is AED 5,000.00'))) -> 0 ->> 'txn_code' $$;
-- The live 64.25 rows of a card.
create function pg_temp.grill(p_last4 text) returns setof public.transactions language sql as $$
  select t.* from public.transactions t join public.cards c on c.card_code = t.card_code
  where t.profile_code = pg_temp.v('p') and c.last4 = p_last4 and t.amount_aed = 64.25
    and t.status in ('pending', 'posted') $$;
create function pg_temp.current_grill(p_last4 text) returns text[] language sql as $$
  select array_agg(l.description order by l.description) from public.statement_lines l
  where l.profile_code = pg_temp.v('p') and l.card_last4 = p_last4 and l.amount_aed = 64.25 and l.is_current $$;

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        't87-' || gen_random_uuid() || '@test.dev', '{}', '{}', now(), now());
select pg_temp.set('uid', (select id::text from auth.users where email like 't87-%' order by created_at desc limit 1));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v('uid'), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.set('p', public.create_profile('t87-' || left(pg_temp.v('uid'), 8), 'Reworded rows'));
reset role;
select set_config('request.jwt.claims', '', true);
with a as (
  insert into public.accounts (profile_code, bank_code, nickname, account_ref, cycle_close_day)
  select pg_temp.v('p'), 'SIB', 'Card ' || x, x, 14 from unnest(array['9231', '9232', '9233', '9234', '9235', '9236']) x
  returning account_code, account_ref
)
insert into public.cards (profile_code, account_code, bank_code, last4)
select pg_temp.v('p'), account_code, 'SIB', account_ref from a;

select pg_temp.set('first', '[["2026-03-09","Sample Grill House CoDubai","64.25"],["2026-03-02","T87 BAKERY","12.00"]]');
select pg_temp.set('later', '[["2026-03-12","T87 PHARMACY","31.00"],["2026-03-09","PAYX*Sample Grill HousDubai","64.25"],
                              ["2026-03-02","T87 BAKERY","12.00"]]');

-- ═══ 1. The later export rewords a row that has an SMS ═══
select pg_temp.set('txn', pg_temp.sms('9231', '20:10'));
select pg_temp.set('a1', pg_temp.new_doc('2026-03-09 21:00+04'));
select pg_temp.set('b1', pg_temp.new_doc('2026-03-13 09:00+04'));
select lives_ok($$ select pg_temp.ingest('a1', pg_temp.v('first')::jsonb, '9231') $$, 'first export');
select is((select array_agg(txn_code) from pg_temp.grill('9231')), array[pg_temp.v('txn')],
          'the first wording joins the SMS transaction');
update public.transactions set notes = 'dinner' where txn_code = pg_temp.v('txn');
select pg_temp.set('res', pg_temp.ingest('b1', pg_temp.v('later')::jsonb, '9231')::text);
select is(pg_temp.v('res')::jsonb->>'lines_reworded', '1', 'the ingest reports one reworded row');
select results_eq($$ select txn_code, notes, status, description from pg_temp.grill('9231') $$,
                  $$ values (pg_temp.v('txn'), 'dinner', 'posted', 'PAYX*SAMPLE GRILL HOUSDUBAI') $$,
                  'still one transaction: same code and notes, the later wording');
select is((select array_agg(evidence_type order by evidence_type) from public.transaction_evidence
           where txn_code = pg_temp.v('txn') and is_active), array['history_line', 'sms'], 'it keeps its SMS');
select is(pg_temp.current_grill('9231'), array['PAYX*SAMPLE GRILL HOUSDUBAI'], 'only the later wording is current');

-- A re-parse of either export, in either order, changes nothing.
select lives_ok($$ select pg_temp.ingest('a1', pg_temp.v('first')::jsonb, '9231') $$, 're-parse the first export');
select results_eq($$ select txn_code, description from pg_temp.grill('9231') $$,
                  $$ values (pg_temp.v('txn'), 'PAYX*SAMPLE GRILL HOUSDUBAI') $$, 'the first wording does not come back');
select lives_ok($$ select pg_temp.ingest('b1', pg_temp.v('later')::jsonb, '9231') $$, 're-parse the later export');
select results_eq($$ select txn_code, description from pg_temp.grill('9231') $$,
                  $$ values (pg_temp.v('txn'), 'PAYX*SAMPLE GRILL HOUSDUBAI') $$, 'still one transaction');
select is((select count(*)::int from public.match_reviews where profile_code = pg_temp.v('p') and status = 'open'), 0,
          'no review is left open');

-- ═══ 2. Two purchases stay two ═══
-- One document prints both.
select pg_temp.set('a2', pg_temp.new_doc('2026-03-13 09:00+04'));
select pg_temp.ingest('a2', '[["2026-03-09","Sample Grill House CoDubai","64.25"],
                              ["2026-03-09","PAYX*Sample Grill HousDubai","64.25"],["2026-03-02","T87 BAKERY","12.00"]]', '9232');
select is((select count(*)::int from pg_temp.grill('9232')), 2, 'rows of one export are never merged');

-- The later export starts on that day, so it may not cover all of it.
select pg_temp.set('a3', pg_temp.new_doc('2026-03-09 21:00+04'));
select pg_temp.set('b3', pg_temp.new_doc('2026-03-13 09:00+04'));
select pg_temp.ingest('a3', pg_temp.v('first')::jsonb, '9233');
select pg_temp.ingest('b3', '[["2026-03-12","T87 PHARMACY","31.00"],["2026-03-09","PAYX*Sample Grill HousDubai","64.25"]]', '9233');
select is((select count(*)::int from pg_temp.grill('9233')), 2, 'an export that starts that day proves nothing about it');

-- Another merchant, or another day.
select pg_temp.set('a4', pg_temp.new_doc('2026-03-09 21:00+04'));
select pg_temp.set('b4', pg_temp.new_doc('2026-03-13 09:00+04'));
select pg_temp.ingest('a4', pg_temp.v('first')::jsonb, '9234');
select pg_temp.ingest('b4', '[["2026-03-10","PAYX*Sample Grill HousDubai","64.25"],["2026-03-09","T87 HARDWARE","64.25"],
                              ["2026-03-02","T87 BAKERY","12.00"]]', '9234');
select is((select count(*)::int from pg_temp.grill('9234')), 3, 'another merchant or another day is another purchase');

-- ═══ 3. Pairs that already have two transactions (what the migration repairs) ═══
create function pg_temp.absorb(p_last4 text) returns int language sql as $$
  select private.absorb_reworded_history_lines(s.stmt_code)
  from public.statements s join public.accounts a using (account_code)
  where a.profile_code = pg_temp.v('p') and a.account_ref = p_last4 and s.kind = 'history_extract' $$;
-- Uploaded at the same instant neither export is the later one, so ingest keeps both rows.
select pg_temp.set('keep5', pg_temp.sms('9235', '20:10'));
select pg_temp.set('a5', pg_temp.new_doc('2026-03-13 09:00+04'));
select pg_temp.set('b5', pg_temp.new_doc('2026-03-13 09:00+04'));
select pg_temp.ingest('a5', pg_temp.v('first')::jsonb, '9235');
select pg_temp.ingest('b5', pg_temp.v('later')::jsonb, '9235');
select is((select count(*)::int from pg_temp.grill('9235')), 2, 'a double-counted purchase');
select pg_temp.set('drop5', (select txn_code from pg_temp.grill('9235') where txn_code <> pg_temp.v('keep5')));
update public.transactions set notes = 'on the copy' where txn_code = pg_temp.v('drop5');
update public.documents set created_at = '2026-03-09 21:00+04' where doc_code = pg_temp.v('a5');
select is(pg_temp.absorb('9235'), 1, 'the repair finds the pair');
select results_eq($$ select txn_code, notes, description from pg_temp.grill('9235') $$,
                  $$ values (pg_temp.v('keep5'), 'on the copy', 'PAYX*SAMPLE GRILL HOUSDUBAI') $$,
                  'the transaction with the SMS stays and takes the copy''s note');
select results_eq($$ select status, void_reason from public.transactions where txn_code = pg_temp.v('drop5') $$,
                  $$ values ('void', 'duplicate_line') $$, 'the copy is voided, not deleted');
select is((select count(*)::int from public.v_spend where profile_code = pg_temp.v('p')
             and txn_code in (pg_temp.v('keep5'), pg_temp.v('drop5'))), 1, 'spend counts it once');
select is(pg_temp.absorb('9235'), 0, 'running it again does nothing');
select is((select count(*)::int from public.match_reviews where profile_code = pg_temp.v('p') and status = 'open'
             and subject_code in (pg_temp.v('keep5'), pg_temp.v('drop5'))), 0, 'and asks nothing');

-- Two SMS are two purchases, however alike the rows.
select pg_temp.sms('9236', '13:05');
select pg_temp.set('a6', pg_temp.new_doc('2026-03-13 09:00+04'));
select pg_temp.set('b6', pg_temp.new_doc('2026-03-13 09:00+04'));
select pg_temp.ingest('a6', pg_temp.v('first')::jsonb, '9236');
select pg_temp.sms('9236', '20:10');
select pg_temp.ingest('b6', pg_temp.v('later')::jsonb, '9236');
select is((select count(*)::int from public.transaction_evidence e join pg_temp.grill('9236') g using (txn_code)
           where e.is_active and e.evidence_type = 'sms'), 2, 'each row has its own SMS');
update public.documents set created_at = '2026-03-09 21:00+04' where doc_code = pg_temp.v('a6');
select is(pg_temp.absorb('9236'), 0, 'two SMS: not a pair');
select is((select count(*)::int from pg_temp.grill('9236')), 2, 'both purchases stay');

select * from finish();
rollback;
