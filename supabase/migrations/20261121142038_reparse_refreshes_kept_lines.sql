-- A re-parse re-reads the lines it keeps.
--
-- ingest_one_statement keys a statement's lines by line_key (dates, amounts, direction,
-- description_raw). A re-parse kept an unchanged line as it was, so a parser fix to anything
-- else (the kind, the card a row belongs to, the merchant name) never reached a statement
-- already ingested: re-parsing only refreshed the statement's header and warnings.
--
--   • private.ingest_one_statement: a kept line takes the new parse's kind, card (card_last4 and
--     card_code), country, description, time, FX rate, fingerprint and raw when any of them
--     changed (these are parse fields, CLAUDE.md §1.10); codes and evidence stay, and the
--     transactions it evidences are re-derived after matching. Its card_code moves only when the
--     printed card changed, so a merge_cards stays. The parse is the record of these fields: a
--     backfill that corrected one in place (20261020120340, 20261010001300) holds because the
--     parser has made the same correction since (2026.10.20, 2026.10.4).
--
-- The body is copied from its latest definition (20261121113539) with only this change.
-- pgTAP 86_reparse_rereads_kept_lines.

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
  v_reread text[];
  v_txn text;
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

  -- Kept lines take this parse's reading of the fields a parser decides (kind, card, place,
  -- description, time, rate, raw), so a parser fix reaches statements already ingested by a
  -- re-parse. The identity (line_key: dates, amounts, direction, description_raw) is equal by
  -- definition; codes and evidence stay. Their transactions are re-derived after matching.
  with reread as (
    update public.statement_lines l set
      line_no = i.line_no,
      txn_time = i.txn_time,
      description = i.description,
      kind = i.kind,
      country_code = i.country_code,
      card_last4 = i.card_last4,
      -- Only a card the parse now reads differently moves the line: a line whose card the owner
      -- merged into another (merge_cards) keeps the card it was merged into.
      card_code = case when l.card_last4 is distinct from i.card_last4
                       then private.ensure_card(v_profile, v_account, v_bank, i.card_last4, i.card_holder,
                                                i.card_last4 is distinct from v_last4)
                       else l.card_code end,
      fx_rate = i.fx_rate,
      legacy_fingerprint = i.legacy_fingerprint,
      raw = i.raw
    from _in_lines i
    where l.profile_code = v_profile and l.stmt_code = v_stmt and l.is_current
      and l.line_key = i.line_key and l.occurrence = i.occurrence
      and (l.kind, l.card_last4, l.description, l.country_code, l.txn_time, l.fx_rate)
          is distinct from (i.kind, i.card_last4, i.description, i.country_code, i.txn_time, i.fx_rate)
    returning l.line_code
  )
  select array_agg(distinct e.txn_code) into v_reread
  from reread r join public.transaction_evidence e on e.line_code = r.line_code and e.is_active;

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
  foreach v_txn in array coalesce(v_reread, '{}') loop
    perform private.refresh_transaction(v_txn);
  end loop;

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
