-- An SMS statement and the statement PDF of the same cycle are one statement, even when the
-- bank dates them a day apart.
--
-- Wio's due-today SMS makes the month-end statement (20261020170933: the cycle closes at 11:59 PM
-- on the last day), but Wio's statement PDF runs "FROM <1st> TO <1st>" and is dated the 1st.
-- ingest_one_statement took an SMS statement over only when the PDF had the same date, so the
-- PDF of a cycle the SMS had already made became a second statement: two anchors for one cycle
-- and a period_overlap review.
--
--   • private.ingest_one_statement: a statement PDF with lines takes over an SMS statement
--     (no document) of the same account whose date falls inside the PDF's period (start
--     exclusive, end inclusive), when no statement has the PDF's date yet. The row keeps its
--     code and sms_code, takes the PDF's date and header, and stops being an SMS statement, as
--     with a same-date takeover. A PDF without a period start adopts nothing.
--   • private.apply_sms_statement: a summary SMS whose cycle a statement PDF already covers
--     (the close inside its period) links to that statement ('statement_exists') instead of
--     making a second one.
--
-- Bodies are copied from their latest definitions (20261015094610, 20261102080341) with only
-- these changes. pgTAP 85_sms_statement_adopted_by_pdf.

CREATE OR REPLACE FUNCTION private.ingest_one_statement(p_doc public.documents, p_stmt jsonb, p_parser_version text, p_account text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_kind text := p_stmt->>'kind';
  v_bank text := p_stmt->>'bank_code';
  v_date date := (p_stmt->>'statement_date')::date;
  v_last4 text := nullif(p_stmt->>'primary_card_last4', '');
  v_totals jsonb := coalesce(p_stmt->'totals', '{}'::jsonb);
  v_n_in integer := jsonb_array_length(coalesce(p_stmt->'lines', '[]'::jsonb));
  v_account text := p_account;
  v_profile text := p_doc.profile_code;
  v_doc text := p_doc.doc_code;
  v_stmt text;
  v_status text;
  v_stmt_doc text;
  v_existing boolean;
  v_own boolean;
  v_gone text[];
  v_superseded int := 0;
  v_inserted int := 0;
  v_match jsonb;
  v_recon text;
  v_warnings jsonb := '[]'::jsonb;
  v_moved int := 0;
  v_close_day int;
begin
  -- An SMS statement (header only, no document) of the same cycle under another date: the
  -- statement PDF takes it over. A bank can date its PDF a day after the close the SMS gives
  -- (Wio: the SMS cycle closes on the 31st, the PDF runs to the 1st), and only the PDF has
  -- lines, so its date wins. The cycle is the PDF's period (start exclusive, end inclusive).
  if v_kind = 'statement' and v_n_in > 0 and (p_stmt->>'period_start') is not null
     and not exists (select 1 from public.statements x
                     where x.profile_code = v_profile and x.account_code = v_account and x.kind = v_kind
                       and x.status = 'active' and x.statement_date = v_date) then
    update public.statements st set statement_date = v_date
    where st.stmt_code = (
      select x.stmt_code from public.statements x
      where x.profile_code = v_profile and x.account_code = v_account and x.kind = 'statement'
        and x.status = 'active' and x.doc_code is null and x.sms_code is not null
        and x.statement_date > (p_stmt->>'period_start')::date
        and x.statement_date <= coalesce((p_stmt->>'period_end')::date, v_date)
      order by x.statement_date desc
      limit 1);
  end if;

  -- The active statement with this identity, else one this same document produced
  -- earlier and a re-parse retired (DB-06): it comes back with its codes intact.
  -- A statement the owner superseded (superseded_by set) is never revived.
  select stmt_code, status, doc_code into v_stmt, v_status, v_stmt_doc from public.statements
  where profile_code = v_profile and account_code = v_account and statement_date = v_date and kind = v_kind
    and (status = 'active' or (status = 'superseded' and superseded_by is null and doc_code = v_doc))
  order by (status = 'active') desc, created_at desc
  limit 1;
  v_existing := v_stmt is not null;

  if v_existing then
    v_own := v_status = 'superseded' or v_stmt_doc is null or v_stmt_doc = v_doc
             or (v_n_in > 0 and not exists (
                   select 1 from public.statement_lines l
                   where l.profile_code = v_profile and l.stmt_code = v_stmt and l.is_current
                     and l.source_doc_codes @> array[v_stmt_doc]));
    if v_own then
      update public.statements set
        status = 'active',
        superseded_by = null,
        doc_code = v_doc,
        statement_reference = p_stmt->>'statement_reference',
        reference_source = p_stmt->>'reference_source',
        period_start = (p_stmt->>'period_start')::date,
        period_end = (p_stmt->>'period_end')::date,
        due_date = (p_stmt->>'due_date')::date,
        opening_balance = (v_totals->>'opening_balance')::numeric,
        closing_balance = (v_totals->>'closing_balance')::numeric,
        total_debits = (v_totals->>'total_debits')::numeric,
        total_credits = (v_totals->>'total_credits')::numeric,
        min_due = (v_totals->>'min_due')::numeric,
        credit_limit = (v_totals->>'credit_limit')::numeric,
        primary_card_last4 = v_last4,
        card_holder = p_stmt->>'card_holder',
        card_type = p_stmt->>'card_type',
        parser_version = p_parser_version,
        warnings = coalesce(p_stmt->'warnings', '[]'::jsonb),
        metadata = coalesce(p_stmt->'metadata', '{}'::jsonb)
      where stmt_code = v_stmt;
    elsif v_n_in > 0 then
      update public.statements s set
        statement_reference = coalesce(s.statement_reference, p_stmt->>'statement_reference'),
        reference_source = case when s.statement_reference is null then p_stmt->>'reference_source'
                                else s.reference_source end,
        period_start = case when s.period_start is null and s.period_end is null
                            then (p_stmt->>'period_start')::date else s.period_start end,
        period_end = case when s.period_start is null and s.period_end is null
                          then (p_stmt->>'period_end')::date else s.period_end end,
        due_date = coalesce(s.due_date, (p_stmt->>'due_date')::date),
        opening_balance = coalesce(s.opening_balance, (v_totals->>'opening_balance')::numeric),
        closing_balance = coalesce(s.closing_balance, (v_totals->>'closing_balance')::numeric),
        total_debits = coalesce(s.total_debits, (v_totals->>'total_debits')::numeric),
        total_credits = coalesce(s.total_credits, (v_totals->>'total_credits')::numeric),
        min_due = coalesce(s.min_due, (v_totals->>'min_due')::numeric),
        credit_limit = coalesce(s.credit_limit, (v_totals->>'credit_limit')::numeric),
        primary_card_last4 = coalesce(s.primary_card_last4, v_last4),
        card_holder = coalesce(s.card_holder, p_stmt->>'card_holder'),
        card_type = coalesce(s.card_type, p_stmt->>'card_type')
      where s.stmt_code = v_stmt;
    end if;
  else
    insert into public.statements (profile_code, account_code, doc_code, kind, statement_reference, reference_source,
      statement_date, period_start, period_end, due_date, opening_balance, closing_balance, total_debits,
      total_credits, min_due, credit_limit, primary_card_last4, card_holder, card_type, parser_version, warnings, metadata)
    values (v_profile, v_account, v_doc, v_kind, p_stmt->>'statement_reference',
      p_stmt->>'reference_source', v_date, (p_stmt->>'period_start')::date, (p_stmt->>'period_end')::date,
      (p_stmt->>'due_date')::date, (v_totals->>'opening_balance')::numeric, (v_totals->>'closing_balance')::numeric,
      (v_totals->>'total_debits')::numeric, (v_totals->>'total_credits')::numeric, (v_totals->>'min_due')::numeric,
      (v_totals->>'credit_limit')::numeric, v_last4, p_stmt->>'card_holder', p_stmt->>'card_type', p_parser_version,
      coalesce(p_stmt->'warnings', '[]'::jsonb), coalesce(p_stmt->'metadata', '{}'::jsonb))
    returning stmt_code into v_stmt;
  end if;

  -- An export whose cycles close on another day than the account's puts rows in the wrong cycle.
  if v_kind = 'history_extract' and (p_stmt->>'period_end') is not null then
    select a.cycle_close_day into v_close_day from public.accounts a where a.account_code = v_account;
    if v_close_day is not null
       and extract(day from (p_stmt->>'period_end')::date)::int
           <> least(v_close_day, extract(day from (date_trunc('month', (p_stmt->>'period_end')::date)
                                                   + interval '1 month - 1 day'))::int) then
      v_warnings := v_warnings || to_jsonb(format(
        'history_extract %s: the export''s cycles close on day %s; the account''s cycle closes on day %s',
        v_date, extract(day from (p_stmt->>'period_end')::date), v_close_day));
    end if;
  end if;

  if v_n_in = 0 then
    v_warnings := v_warnings || to_jsonb(format('%s %s: this document has no transaction rows%s', v_kind, v_date,
      case when v_existing and not v_own then '; the statement and its lines from other documents are kept' else '' end));
  end if;

  -- Incoming lines with their stable identity.
  create temp table if not exists _in_lines (
    line_no int, line_key text, occurrence smallint, txn_date date, txn_time time, posting_date date,
    description_raw text, description text, amount_original numeric, currency_original text, amount_aed numeric,
    fx_rate numeric, direction text, kind text, country_code text, card_last4 text, card_holder text,
    legacy_fingerprint text, raw jsonb
  ) on commit drop;
  truncate _in_lines;

  insert into _in_lines
  select x.line_no, x.line_key,
         row_number() over (partition by x.line_key order by x.line_no)::smallint,
         x.txn_date, x.txn_time, x.posting_date, x.description_raw, x.description, x.amount_original,
         x.currency_original, x.amount_aed, x.fx_rate, x.direction, x.kind, x.country_code, x.card_last4,
         x.card_holder, x.legacy_fingerprint, x.raw
  from (
    select (j->>'line_no')::int as line_no,
           -- One definition of a line's identity (case-insensitive since 20261015095636).
           private.statement_line_key(v_account, (j->>'txn_date')::date, (j->>'posting_date')::date,
             (j->>'amount_original')::numeric, j->>'currency_original', (j->>'amount_aed')::numeric,
             j->>'direction', j->>'description_raw') as line_key,
           (j->>'txn_date')::date as txn_date,
           (j->>'txn_time')::time as txn_time,
           (j->>'posting_date')::date as posting_date,
           j->>'description_raw' as description_raw,
           coalesce(private.normalize_text(j->>'merchant_normalized'), private.normalize_text(j->>'description_raw'), 'UNKNOWN') as description,
           (j->>'amount_original')::numeric(14,2) as amount_original,
           j->>'currency_original' as currency_original,
           (j->>'amount_aed')::numeric(14,2) as amount_aed,
           nullif((j->>'fx_rate')::numeric(18,8), 0) as fx_rate,  -- below 1e-8 rounds to 0: unknown (X-33)
           j->>'direction' as direction,
           j->>'kind' as kind,
           j->>'country_code' as country_code,
           nullif(j->>'card_last4', '') as card_last4,
           j->>'card_holder' as card_holder,
           j->>'legacy_fingerprint' as legacy_fingerprint,
           j as raw
    from jsonb_array_elements(coalesce(p_stmt->'lines', '[]'::jsonb)) j
  ) x;

  -- This document's lines that vanished from its new parse: withdraw its
  -- evidence; a line nobody evidences any more leaves the ledger.
  with r as (
    update public.statement_lines l set source_doc_codes = array_remove(l.source_doc_codes, v_doc)
    where l.profile_code = v_profile and l.stmt_code = v_stmt and l.is_current
      and l.source_doc_codes @> array[v_doc]
      and not exists (select 1 from _in_lines i where i.line_key = l.line_key and i.occurrence = l.occurrence)
    returning l.line_code, l.source_doc_codes
  )
  select array_agg(line_code) filter (where cardinality(source_doc_codes) = 0) into v_gone from r;
  v_superseded := private.detach_lines(v_profile, v_gone);

  -- Unchanged lines this document also evidences.
  update public.statement_lines l set source_doc_codes = l.source_doc_codes || v_doc
  from _in_lines i
  where l.profile_code = v_profile and l.stmt_code = v_stmt and l.is_current
    and l.line_key = i.line_key and l.occurrence = i.occurrence
    and not (l.source_doc_codes @> array[v_doc]);

  -- New lines (unchanged ones keep their codes and evidence).
  insert into public.statement_lines (stmt_code, profile_code, account_code, card_code, evidence_type, line_no,
    line_key, occurrence, txn_date, txn_time, posting_date, description_raw, description, amount_original,
    currency_original, amount_aed, fx_rate, direction, kind, country_code, card_last4, legacy_fingerprint, raw,
    source_doc_codes)
  select v_stmt, v_profile, v_account,
         private.ensure_card(v_profile, v_account, v_bank, i.card_last4, i.card_holder,
                             i.card_last4 is distinct from v_last4),
         case when v_kind = 'statement' then 'statement_line' else 'history_line' end,
         i.line_no, i.line_key, i.occurrence, i.txn_date, i.txn_time, i.posting_date, i.description_raw,
         i.description, i.amount_original, i.currency_original, i.amount_aed, i.fx_rate, i.direction, i.kind,
         i.country_code, i.card_last4, i.legacy_fingerprint, i.raw, array[v_doc]
  from _in_lines i
  where not exists (select 1 from public.statement_lines l
                    where l.stmt_code = v_stmt and l.line_key = i.line_key and l.occurrence = i.occurrence);
  get diagnostics v_inserted = row_count;

  -- A line that is current again (re-added after a parser fix) is re-activated.
  update public.statement_lines l set is_current = true, superseded_at = null, line_no = i.line_no,
    source_doc_codes = array_append(array_remove(l.source_doc_codes, v_doc), v_doc)
  from _in_lines i
  where l.stmt_code = v_stmt and not l.is_current and l.line_key = i.line_key and l.occurrence = i.occurrence;

  -- A row another history statement still holds (the export's cycles moved) keeps its transaction.
  v_moved := private.rebucket_history_lines(v_stmt);
  v_match := private.match_statement_lines(v_stmt);

  -- Period overlap with another real statement of the same account.
  if v_kind = 'statement' and (p_stmt->>'period_start') is not null and (p_stmt->>'period_end') is not null then
    insert into public.match_reviews (profile_code, account_code, subject_type, subject_code, reason, candidates)
    select v_profile, v_account, 'statement', v_stmt, 'period_overlap',
           jsonb_agg(jsonb_build_object('stmt_code', o.stmt_code, 'statement_date', o.statement_date))
    from public.statements o
    where o.profile_code = v_profile and o.account_code = v_account
      and o.kind = 'statement' and o.status = 'active' and o.stmt_code <> v_stmt
      and o.period_start is not null and o.period_end is not null
      and least(o.period_end, (p_stmt->>'period_end')::date) - greatest(o.period_start, (p_stmt->>'period_start')::date) > 3
    having count(*) > 0
    on conflict do nothing;
  end if;

  v_recon := private.reconcile_statement(v_stmt);

  return jsonb_build_object(
    'stmt_code', v_stmt, 'account_code', v_account, 'kind', v_kind, 'replaced', v_existing,
    'lines_new', v_inserted, 'lines_superseded', v_superseded, 'lines_moved', v_moved, 'match', v_match, 'recon', v_recon,
    'warnings', v_warnings
  );
end;
$function$;


create or replace function private.apply_sms_statement(p_sms_code text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  s public.sms_messages%rowtype;
  v_day int;
  v_received date;
  v_close date;
  v_prev date;
  v_due date;
  v_stmt text;
  v_stmt_date date;
begin
  select * into s from public.sms_messages where sms_code = p_sms_code;
  if s.account_code is null or s.amount is null then
    return 'unknown_card';
  end if;

  -- A summary that prints its statement date (Emirates NBD's mini statement) names the cycle
  -- itself; otherwise the close day is the account's, as below.
  v_stmt_date := (s.parsed_fields->>'statement_date')::date;
  if v_stmt_date is not null then
    v_day := extract(day from v_stmt_date)::int;
  else
    select coalesce(a.cycle_close_day,
             (select extract(day from h.period_end)::int from public.statements h
              where h.account_code = a.account_code and h.kind = 'history_extract' and h.status = 'active'
                and h.period_end is not null
              order by h.statement_date desc limit 1))
    into v_day
    from public.accounts a where a.account_code = s.account_code;
  end if;
  if v_day is null then
    update public.sms_messages set parsed_fields = parsed_fields || '{"statement":"cycle_unknown"}'::jsonb
    where sms_code = p_sms_code;
    return 'cycle_unknown';
  end if;

  -- The cycle that closed on or before the day the SMS arrived; day 31 means month end.
  v_received := public.dubai_date(s.received_at);
  if v_stmt_date is not null then
    v_close := v_stmt_date;
  else
    v_close := make_date(extract(year from v_received)::int, extract(month from v_received)::int,
                         least(v_day, extract(day from (date_trunc('month', v_received) + interval '1 month - 1 day'))::int));
    if v_close > v_received then
      v_close := (date_trunc('month', v_received) - interval '1 day')::date;
      v_close := make_date(extract(year from v_close)::int, extract(month from v_close)::int,
                           least(v_day, extract(day from v_close)::int));
    end if;
  end if;
  v_prev := (date_trunc('month', v_close) - interval '1 day')::date;
  v_prev := make_date(extract(year from v_prev)::int, extract(month from v_prev)::int,
                      least(v_day, extract(day from v_prev)::int));
  v_due := (s.parsed_fields->>'due_date')::date;
  -- "Your credit payment is due today" (Wio) prints no date: it is due the day it arrived.
  if v_due is null and exists (select 1 from public.sms_templates t
                               where t.template_code = s.template_code and t.due_on_receipt) then
    v_due := v_received;
    update public.sms_messages set parsed_fields = parsed_fields || jsonb_build_object('due_date', v_due::text)
    where sms_code = p_sms_code;
  end if;
  if v_due <= v_close then
    update public.sms_messages set parsed_fields = parsed_fields || '{"statement":"due_before_close"}'::jsonb
    where sms_code = p_sms_code;
    return 'due_before_close';
  end if;

  -- A statement for this cycle already: the same date, or a statement PDF whose period holds
  -- the close (start exclusive, end inclusive), dated a day or so after it (Wio).
  select st.stmt_code into v_stmt from public.statements st
  where st.account_code = s.account_code and st.kind = 'statement' and st.status = 'active'
    and (st.statement_date = v_close
         or (st.doc_code is not null and v_close > st.period_start
             and v_close <= coalesce(st.period_end, st.statement_date)))
  order by (st.statement_date = v_close) desc, st.statement_date
  limit 1;
  if v_stmt is not null then
    update public.sms_messages set parsed_fields = parsed_fields || jsonb_build_object('stmt_code', v_stmt)
    where sms_code = p_sms_code;
    return 'statement_exists';
  end if;

  insert into public.statements (profile_code, account_code, kind, statement_date, period_start, period_end,
                                 due_date, closing_balance, min_due, primary_card_last4, sms_code, metadata)
  values (s.profile_code, s.account_code, 'statement', v_close, v_prev + 1, v_close,
          v_due, s.amount, (s.parsed_fields->>'min_due')::numeric, s.card_last4, p_sms_code,
          jsonb_build_object('source', 'sms'))
  returning stmt_code into v_stmt;
  update public.sms_messages set parsed_fields = parsed_fields || jsonb_build_object('stmt_code', v_stmt)
  where sms_code = p_sms_code;
  perform private.reconcile_statement(v_stmt);
  return 'statement';
end;
$$;
