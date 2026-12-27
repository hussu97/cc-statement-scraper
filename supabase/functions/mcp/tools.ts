// The tools an AI app sees: name, what it does, and the arguments it takes. What each one runs is
// private.mcp_operation() in the database (the same names; _tests/mcp_tools_test.ts compares them),
// and the database alone decides whether a connection may run it.

export type Schema = {
  type: "string" | "integer" | "boolean" | "array" | "object";
  description?: string;
  enum?: readonly string[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: false;
  nullable?: boolean;
};

export interface Tool {
  name: string;
  title: string;
  description: string;
  write: boolean;
  /** Removes something, or changes many rows at once: the call must carry confirm: true. */
  destructive: boolean;
  input: Schema;
}

const str = (description: string, extra: Partial<Schema> = {}): Schema => ({
  type: "string",
  description,
  maxLength: 200,
  ...extra,
});
const pick = (description: string, values: readonly string[]): Schema => ({
  type: "string",
  description,
  enum: values,
});
const code = (prefix: string, description: string): Schema => ({
  type: "string",
  description,
  pattern: `^${prefix}_[0-9a-z]{26}$`,
});
const day = (description: string): Schema => ({
  type: "string",
  description: `${description} (YYYY-MM-DD)`,
  pattern: "^\\d{4}-\\d{2}-\\d{2}$",
});
const month = (description: string): Schema => ({
  type: "string",
  description: `${description} (first of the month, YYYY-MM-01)`,
  pattern: "^\\d{4}-\\d{2}-01$",
});
const money = (description: string): Schema => ({
  type: "string",
  description: `${description}, as a decimal string like "1250.50"`,
  pattern: "^-?\\d{1,12}(\\.\\d{1,2})?$",
});
const number = (description: string): Schema => ({
  type: "string",
  description: `${description}, as a decimal string`,
  pattern: "^\\d{1,12}(\\.\\d{1,8})?$",
});
const int = (description: string, minimum: number, maximum: number): Schema => ({
  type: "integer",
  description,
  minimum,
  maximum,
});
const bool = (description: string): Schema => ({ type: "boolean", description });
const list = (items: Schema, description: string, maxItems = 200): Schema => ({
  type: "array",
  description,
  items,
  minItems: 1,
  maxItems,
});
const orNull = (s: Schema): Schema => ({ ...s, nullable: true, description: `${s.description}. null clears it` });
const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({
  type: "object",
  ...(description ? { description } : {}),
  properties,
  ...(required.length ? { required } : {}),
  additionalProperties: false,
});

const ACCOUNT = code("acc", "Account code, from list_accounts");
const CARD = code("crd", "Card code, from list_accounts");
const CATEGORY = code("cat", "Category code, from list_categories");
const TXN = code("txn", "Transaction code, from list_transactions");
const MERCHANT = code("mer", "Merchant code");
const HOLDING = code("hld", "Holding code, from list_holdings");
const RANGE = { from: day("First day"), to: day("Last day") };
const PAGE = (max: number, normal: number) => ({
  limit: int(`Rows to return (${normal} unless given)`, 1, max),
  offset: int("Rows to skip", 0, 1_000_000),
});
const SPEND_FILTERS = {
  category_codes: list({ type: "string", pattern: "^(cat_[0-9a-z]{26}|__uncategorized__)$" }, "Only these categories"),
  bank_codes: list({ type: "string", pattern: "^[A-Z0-9_]{2,20}$" }, "Only these banks, e.g. FAB"),
  card_codes: list(CARD, "Only these cards"),
  instruments: list({ type: "string", enum: ["credit_card", "debit_card"] }, "Credit or debit cards only"),
  q: str("Words in the description or merchant, no digits", { maxLength: 80 }),
};
const TXN_FILTER = obj(
  {
    from: day("First day"),
    to: day("Last day"),
    account: ACCOUNT,
    card: CARD,
    category: str("Category code, or none for uncategorised", { pattern: "^(cat_[0-9a-z]{26}|none)$" }),
    status: pick("Status", ["pending", "posted", "void", "orphaned"]),
    source: pick("Where it was seen", ["sms", "statement", "both"]),
    q: str("Words in the description or merchant, no digits", { maxLength: 80 }),
    scope: pick("spending = what the Activity screen shows", ["spending"]),
  },
  [],
  "Which transactions",
);
const CONDITIONS = obj(
  {
    amount_min: money("Smallest amount"),
    amount_max: money("Largest amount"),
    bank_code: str("Only this bank", { maxLength: 20 }),
    card_code: CARD,
    currency: str("Only this currency, e.g. USD", { pattern: "^[A-Z]{3}$" }),
    kind: str("Only this kind of transaction", { maxLength: 30 }),
    direction: pick("Money out or in", ["debit", "credit"]),
  },
  [],
  "Extra conditions, all optional",
);
const MATCH = pick("How the pattern is compared with the description", ["exact", "prefix", "contains", "regex"]);
const CATEGORY_KIND = pick("Kind", ["spend", "income", "transfer", "fee", "ignore", "saving", "support"]);

type Def = [name: string, title: string, description: string, properties?: Record<string, Schema>, required?: string[]];

const READS: Def[] = [
  [
    "get_overview",
    "Overview",
    "A month at a glance: spend, comparisons, projected month end, top categories, card balances and payments due, recent activity.",
    { month: month("Month, this one unless given") },
  ],
  [
    "get_filter_options",
    "Filter options",
    "The ledger's accounts, cards, categories, banks and date range, with the codes other tools take.",
  ],
  [
    "list_transactions",
    "Transactions",
    "Transactions, newest first (or largest first), with filters. `total` counts every match.",
    {
      ...RANGE,
      account_code: ACCOUNT,
      card_code: CARD,
      merchant_code: MERCHANT,
      category_code: str("Category code, or none for uncategorised", { pattern: "^(cat_[0-9a-z]{26}|none)$" }),
      status: pick("Status", ["pending", "posted", "void", "orphaned"]),
      kind: pick("Kind", [
        "purchase",
        "refund",
        "payment",
        "fee",
        "interest",
        "cash_advance",
        "adjustment",
        "transfer_in",
        "transfer_out",
      ]),
      direction: pick("Money out or in", ["debit", "credit"]),
      source: pick("Where it was seen", ["sms", "statement", "both"]),
      min_aed: money("Smallest amount in AED"),
      max_aed: money("Largest amount in AED"),
      q: str("Words in the description or merchant", { maxLength: 80 }),
      spending_only: bool(
        "Only what the Activity screen counts as spending (leaves out salary, transfers, card payments)",
      ),
      sort: pick("Order", ["newest", "largest"]),
      ...PAGE(200, 50),
    },
  ],
  [
    "get_transaction",
    "One transaction",
    "One transaction with its evidence (statement line, bank message details) and any reversal pair.",
    { txn_code: TXN },
    ["txn_code"],
  ],
  ["get_transactions_summary", "Totals for a filter", "Count and net AED of every transaction matching a filter.", {
    filter: TXN_FILTER,
  }],
  ["get_day_totals", "Totals per day", "Count and net AED for the days given.", {
    days: list(day("Day"), "Days", 100),
    filter: TXN_FILTER,
  }, ["days"]],
  ["get_spend_series", "Spend over time", "Spend per day, week or month, optionally split by a group.", {
    ...RANGE,
    grain: pick("Bucket", ["day", "week", "month"]),
    group_by: pick("Split by", ["none", "category", "merchant", "account", "card"]),
    top: int("Keep this many groups and fold the rest into Other", 1, 50),
    ...SPEND_FILTERS,
  }, ["from", "to"]],
  ["get_spend_breakdown", "Spend by group", "Spend in a period by category, bank or merchant, with shares.", {
    ...RANGE,
    group_by: pick("Group", ["category", "bank", "merchant"]),
    top: int("Groups to list", 1, 50),
    ...SPEND_FILTERS,
  }, ["from", "to", "group_by"]],
  [
    "get_category_breakdown",
    "Categories compared",
    "Spend per category in a period against the period before.",
    RANGE,
    ["from", "to"],
  ],
  ["get_top_merchants", "Top merchants", "Merchants by spend in a period.", {
    ...RANGE,
    limit: int("Merchants to list", 1, 200),
  }, ["from", "to"]],
  ["get_daily_spend", "Daily spend", "Spend on each day of a period.", RANGE, ["from", "to"]],
  [
    "get_spend_by_hour_and_weekday",
    "When money is spent",
    "Spend by weekday (1 = Monday) and hour, Dubai time.",
    RANGE,
    ["from", "to"],
  ],
  ["get_foreign_spend", "Foreign currency spend", "Spend per currency with the rate paid.", RANGE, ["from", "to"]],
  ["compare_years", "Year on year", "Spend per month in a year and the year before.", {
    year: int("Year", 2000, 2100),
  }],
  [
    "list_unusual_transactions",
    "Unusual transactions",
    "Transactions far above what that merchant or category usually costs.",
    RANGE,
    ["from", "to"],
  ],
  [
    "list_recurring",
    "Subscriptions and repeats",
    "Recurring payments: cadence, expected amount, next date, yearly cost, price changes.",
  ],
  ["list_insights", "Insights", "Open insights: budget risks, price changes, statements due, large transactions."],
  ["get_budget_status", "Budgets", "Each budget in a month: spent, projected, over pace or not.", {
    month: month("Month, this one unless given"),
    include_inactive: bool("Also budgets not in force that month"),
  }],
  [
    "list_accounts",
    "Accounts and cards",
    "Credit card and bank accounts with balances and cards. Numbers show the last four digits only.",
  ],
  [
    "list_statements",
    "Statements",
    "Card statements, newest first: balances, minimum due, due date, paid or not, reconciliation.",
    { account_code: ACCOUNT, ...PAGE(200, 24) },
  ],
  ["get_statement", "One statement", "One statement: totals, every line, reconciliation checks.", {
    stmt_code: code("stm", "Statement code, from list_statements"),
  }, ["stmt_code"]],
  [
    "list_documents",
    "Uploaded documents",
    "Statement files and whether each was read, with counts per status. The files themselves are not available here.",
    {
      status: str("Only this status, e.g. failed", { maxLength: 30 }),
      ...PAGE(200, 50),
    },
  ],
  ["get_document_log", "Document log", "What happened while one document was read.", {
    doc_code: code("doc", "Document code, from list_documents"),
  }, ["doc_code"]],
  [
    "get_ingestion_health",
    "Data sources",
    "Whether bank messages, mailboxes and broker syncs are arriving. No addresses or credentials.",
  ],
  ["get_cash_position", "Cash", "Bank account balances and how fresh each is."],
  ["get_cash_flow", "Cash flow", "Money in and out per month and flow.", { ...RANGE, account_code: ACCOUNT }, [
    "from",
    "to",
  ]],
  ["get_savings", "Savings", "Money moved into savings and investments in a period.", {
    ...RANGE,
    account_code: ACCOUNT,
  }, ["from", "to"]],
  [
    "get_account_ledger",
    "Bank account ledger",
    "A bank account's movements with running balances (at most 400 days).",
    { account_code: ACCOUNT, ...RANGE },
    ["account_code", "from", "to"],
  ],
  ["get_account_balance_history", "Account balance over time", "A bank account's balance per day (at most 400 days).", {
    account_code: ACCOUNT,
    ...RANGE,
  }, ["account_code", "from", "to"]],
  ["get_net_worth", "Net worth", "Cash, investments and what the cards owe, now."],
  ["get_net_worth_history", "Net worth over time", "Net worth per month.", {
    months: int("Months, 12 unless given", 1, 120),
  }],
  [
    "list_holdings",
    "Investments",
    "Every holding (metals, plans, shares, deposits, savings accounts) with value, cost and gain.",
  ],
  ["get_holding", "One investment", "A holding's payments, recorded values and attachment names.", {
    holding_code: HOLDING,
  }, ["holding_code"]],
  ["get_holdings_history", "Investments over time", "Value of the investments per day (at most 400 days).", RANGE, [
    "from",
    "to",
  ]],
  ["get_holding_returns", "Investment returns", "Growth, income and yearly return over a period.", {
    period: pick("Period", ["all", "ytd", "12m", "30d", "90d"]),
  }],
  ["get_metal_prices", "Gold and silver prices", "AED per gram over time (at most 400 days).", {
    quote: pick("Quote", ["gold_18k", "gold_21k", "gold_22k", "gold_24k", "gold_spot", "silver_retail", "silver_spot"]),
    ...RANGE,
  }, ["quote", "from", "to"]],
  ["list_structured_notes", "Structured notes", "Structured notes with status, coupons and barriers."],
  ["get_structured_note", "One structured note", "A note's terms, observations and payments.", {
    holding_code: HOLDING,
  }, ["holding_code"]],
  ["list_broker_accounts", "Broker accounts", "Synced broker accounts with value and last sync."],
  ["get_broker_portfolio", "Broker portfolio", "One broker account's positions, cash and transactions.", {
    account_code: ACCOUNT,
  }, ["account_code"]],
  ["get_broker_position", "One broker position", "One security in a broker account over time.", {
    account_code: ACCOUNT,
    isin: str("ISIN", { pattern: "^[A-Z]{2}[A-Z0-9]{9}[0-9]$" }),
  }, ["account_code", "isin"]],
  ["get_india_overview", "India investments", "Kite and Coin together, in INR: value, profit, period returns.", {
    period: pick("Period", ["30d", "90d", "ytd", "12m"]),
  }],
  ["list_categories", "Categories", "Every category with its kind and parent."],
  ["list_rules", "Category rules", "The rules that categorise transactions, in the order they apply."],
  ["preview_rule", "Try a rule", "How many past transactions a rule would match and change. Saves nothing.", {
    match_type: MATCH,
    pattern: str("Text to look for, no digits"),
    category_code: CATEGORY,
    conditions: CONDITIONS,
    priority: int("Lower runs first", 0, 100_000),
    rule_code: code("rul", "The rule being edited, if any"),
  }, ["match_type", "pattern", "category_code"]],
  ["search_merchants", "Find a merchant", "Merchants in this ledger by name.", {
    q: str("Part of the name, no digits", { maxLength: 80 }),
    ...PAGE(200, 50),
  }],
  ["get_merchant", "One merchant", "Visits, average and six-month total for a merchant, and its category.", {
    merchant_code: MERCHANT,
  }, ["merchant_code"]],
  ["list_merchant_categories", "Merchant categories", "Merchants with a category set by hand or suggested.", {
    source: pick("Only these", ["manual", "llm"]),
  }],
  [
    "list_reviews",
    "Reviews waiting",
    "Open questions: ambiguous matches, unknown cards, unreadable messages, with what each is about.",
    PAGE(100, 20),
  ],
];

const KEEP = "Only the fields given change.";
const WRITES: (Def | [...Def, "destructive"])[] = [
  [
    "set_transaction_category",
    "Categorise a transaction",
    "Set or clear one transaction's category, or the category of everything from its merchant.",
    {
      txn_code: TXN,
      category_code: orNull(CATEGORY),
      apply_to_merchant: bool("Apply to every transaction from this merchant, past and future"),
    },
    ["txn_code", "category_code"],
  ],
  ["update_transaction", "Edit a transaction", `Change a transaction's note, or leave it out of spending. ${KEEP}`, {
    txn_code: TXN,
    notes: orNull(str("Note", { maxLength: 1000 })),
    exclude_from_spend: bool("Leave out of spending"),
  }, ["txn_code"]],
  [
    "bulk_update_transactions",
    "Edit many transactions",
    "Categorise or exclude many transactions: a list of codes, or everything matching a filter. Check get_transactions_summary first.",
    {
      patch: obj(
        { manual_category_code: orNull(CATEGORY), exclude_from_spend: bool("Leave out of spending") },
        [],
        "The change",
      ),
      txn_codes: list(TXN, "These transactions", 2000),
      filter: TXN_FILTER,
    },
    ["patch"],
    "destructive",
  ],
  ["update_account", "Edit an account", `Change an account's nickname, or a card account's credit limit. ${KEEP}`, {
    account_code: ACCOUNT,
    nickname: orNull(str("Nickname", { maxLength: 60 })),
    credit_limit: orNull(money("Credit limit")),
  }, ["account_code"]],
  ["update_card", "Name a card", "Set the name the Wallet app shows for a card, so Wallet payments find it.", {
    card_code: CARD,
    wallet_name: orNull(str("Wallet name", { maxLength: 64 })),
  }, ["card_code", "wallet_name"]],
  [
    "add_tracked_account",
    "Track another account",
    "Start keeping records for a current or savings account the person already has. Opens nothing anywhere. Give only the last digits the bank prints, never the whole number.",
    {
      bank_code: str("Bank, from get_filter_options", { maxLength: 20 }),
      kind: pick("Kind", ["current", "savings"]),
      last_digits: str("The last 3 to 6 digits", { pattern: "^[0-9]{3,6}$" }),
      nickname: str("Nickname", { maxLength: 60 }),
      currency: str("Currency, AED unless given", { pattern: "^[A-Z]{3}$" }),
    },
    ["bank_code", "kind", "last_digits"],
  ],
  [
    "record_account_balance",
    "Record a balance",
    "Write down an account's balance now or at a time.",
    {
      account_code: ACCOUNT,
      balance: money("Balance"),
      as_of: str("When, ISO 8601 with a time zone; now unless given", { maxLength: 40 }),
    },
    ["account_code", "balance"],
  ],
  [
    "add_account_entry",
    "Add a missing entry",
    "Write down a deposit or withdrawal that is missing from an account's records. Moves nothing.",
    {
      account_code: ACCOUNT,
      direction: pick("credit = in, debit = out", ["credit", "debit"]),
      amount: money("Amount"),
      entry_date: day("Date, today or earlier"),
      description: str("What it was", { maxLength: 80 }),
    },
    ["account_code", "direction", "amount", "entry_date"],
  ],
  [
    "remove_account_entry",
    "Remove an added entry",
    "Remove an entry that was added by hand.",
    { entry_code: code("aen", "Entry code") },
    ["entry_code"],
    "destructive",
  ],
  ["create_category", "Add a category", "Add a category.", {
    name: str("Name", { minLength: 1, maxLength: 60 }),
    kind: CATEGORY_KIND,
    parent_code: CATEGORY,
    color_token: str("Colour token another category uses", { maxLength: 40 }),
  }, ["name", "kind"]],
  ["update_category", "Edit a category", `Rename, re-kind, move, or archive a category. ${KEEP}`, {
    category_code: CATEGORY,
    name: str("Name", { minLength: 1, maxLength: 60 }),
    kind: CATEGORY_KIND,
    parent_code: orNull(CATEGORY),
    color_token: orNull(str("Colour token", { maxLength: 40 })),
    archived: bool("Archive (true) or bring back (false)"),
  }, ["category_code"]],
  [
    "create_rule",
    "Add a category rule",
    "Categorise matching transactions, past and future. Try it with preview_rule first.",
    {
      name: str("Name", { maxLength: 80 }),
      category_code: CATEGORY,
      match_type: MATCH,
      pattern: str("Text to look for, no digits", { minLength: 1 }),
      priority: int("Lower runs first, 100 unless given", 0, 100_000),
      conditions: CONDITIONS,
      active: bool("On unless false"),
    },
    ["category_code", "match_type", "pattern"],
  ],
  ["update_rule", "Edit a category rule", `Change a rule, or turn it on or off. ${KEEP}`, {
    rule_code: code("rul", "Rule code, from list_rules"),
    name: orNull(str("Name", { maxLength: 80 })),
    category_code: CATEGORY,
    match_type: MATCH,
    pattern: str("Text to look for, no digits", { minLength: 1 }),
    priority: int("Lower runs first", 0, 100_000),
    conditions: CONDITIONS,
    active: bool("On or off"),
  }, ["rule_code"]],
  [
    "delete_rule",
    "Delete a category rule",
    "Delete a rule. Transactions it categorised are worked out again without it.",
    { rule_code: code("rul", "Rule code, from list_rules") },
    ["rule_code"],
    "destructive",
  ],
  ["set_merchant_category", "Categorise a merchant", "Set the category of everything from a merchant.", {
    merchant_code: MERCHANT,
    category_code: CATEGORY,
  }, ["merchant_code", "category_code"]],
  [
    "clear_merchant_category",
    "Clear a merchant's category",
    "Remove a merchant's category, so rules decide again.",
    { merchant_code: MERCHANT },
    ["merchant_code"],
    "destructive",
  ],
  [
    "reject_merchant_suggestion",
    "Reject a suggestion",
    "Turn down the suggested category of a merchant, so it isn't asked again.",
    { merchant_code: MERCHANT },
    ["merchant_code"],
  ],
  ["create_budget", "Add a budget", "Add a monthly budget: overall, or for a category and/or a card account.", {
    amount_aed: money("Amount per month in AED"),
    category_code: CATEGORY,
    account_code: ACCOUNT,
    effective_from: month("From"),
    effective_to: day("Until, if it ends"),
  }, ["amount_aed", "effective_from"]],
  ["update_budget", "Edit a budget", `Change a budget. ${KEEP}`, {
    budget_code: code("bud", "Budget code, from get_budget_status"),
    amount_aed: money("Amount per month in AED"),
    category_code: orNull(CATEGORY),
    account_code: orNull(ACCOUNT),
    effective_from: month("From"),
    effective_to: orNull(day("Until")),
  }, ["budget_code"]],
  [
    "delete_budget",
    "Delete a budget",
    "Delete a budget.",
    { budget_code: code("bud", "Budget code, from get_budget_status") },
    ["budget_code"],
    "destructive",
  ],
  ["dismiss_insight", "Dismiss an insight", "Dismiss an insight.", {
    insight_code: code("ins", "Insight code, from list_insights"),
  }, ["insight_code"]],
  ["dismiss_unusual_transaction", "Mark as expected", "Say an unusual transaction is fine, so it stops being listed.", {
    txn_code: TXN,
  }, ["txn_code"]],
  [
    "save_holding",
    "Add or edit an investment",
    "Add a holding, or replace one's details when holding_code is given (send every field it should keep: a field left out is cleared). Metals need metal, grams, form and karat or purity; shares need units; deposits need principal, rate_pct, acquired_on and maturity_on.",
    {
      holding_code: HOLDING,
      name: str("Name", { minLength: 1, maxLength: 80 }),
      kind: pick("Kind", ["metal", "plan", "broker", "security", "deposit"]),
      currency: str("Currency", { pattern: "^[A-Z]{3}$" }),
      institution: str("Where it is held", { maxLength: 80 }),
      metal: pick("Metal", ["gold", "silver"]),
      grams: number("Weight in grams"),
      karat: int("Gold karat: 24, 22, 21 or 18", 18, 24),
      fineness: int("24K gold fineness: 9999, 9995, 9990 or 9950", 9950, 9999),
      purity: number("Silver purity, 0 to 1"),
      form: pick("Form", ["bar", "coin", "jewellery"]),
      cost_aed: money("What a metal cost in AED"),
      units: number("Shares or units"),
      symbol: str("Ticker for price updates", { maxLength: 20 }),
      principal: money("Deposit principal"),
      rate_pct: number("Yearly rate in percent"),
      acquired_on: day("Bought or started"),
      maturity_on: day("Deposit maturity"),
      notes: str("Notes", { maxLength: 500 }),
      link_pattern: str("Text in a payment's description that belongs to this holding", { maxLength: 60 }),
      link_exact: bool("Match link_pattern exactly"),
    },
    ["name", "kind"],
  ],
  [
    "close_holding",
    "Close an investment",
    "Mark a holding as sold or ended. Its history is kept.",
    { holding_code: HOLDING },
    ["holding_code"],
    "destructive",
  ],
  [
    "record_holding_value",
    "Record an investment's value",
    "Record a value (plans, broker accounts) or unit price (shares).",
    {
      holding_code: HOLDING,
      value: money("Value, in the holding's currency"),
      unit_price: number("Price of one unit"),
      as_of: day("Date, today unless given"),
    },
    ["holding_code"],
  ],
  ["add_holding_flow", "Add an investment payment", "Record money put in, taken out, or income from a holding.", {
    holding_code: HOLDING,
    kind: pick("Kind", ["contribution", "withdrawal", "income"]),
    flow_date: day("Date, today or earlier"),
    amount: money("Amount in the holding's currency"),
    amount_aed: money("Amount in AED, worked out when left out"),
    notes: str("Note", { maxLength: 200 }),
  }, ["holding_code", "kind", "flow_date", "amount"]],
  [
    "remove_holding_flow",
    "Remove an investment payment",
    "Remove a payment recorded on a holding.",
    { flow_code: code("hfl", "Flow code, from get_holding") },
    ["flow_code"],
    "destructive",
  ],
  [
    "link_transaction_to_holding",
    "Link a payment to an investment",
    "Say a transaction paid into or came from a holding, or unlink it with null.",
    {
      txn_code: TXN,
      holding_code: orNull(HOLDING),
      kind: pick("Kind", ["contribution", "withdrawal", "income"]),
    },
    ["txn_code", "holding_code"],
  ],
  [
    "track_account_as_investment",
    "Track savings as an investment",
    "Count a bank account as an investment, with its interest rate.",
    {
      account_code: ACCOUNT,
      rate_pct: number("Yearly rate in percent"),
      name: str("Name", { maxLength: 80 }),
    },
    ["account_code"],
  ],
  [
    "cancel_structured_note",
    "Remove a structured note",
    "Remove a structured note that was added by mistake.",
    { holding_code: HOLDING },
    ["holding_code"],
    "destructive",
  ],
  [
    "resolve_review",
    "Answer a review",
    "Answer one open review, with exactly one kind of answer.",
    {
      review_code: code("rev", "Review code, from list_reviews"),
      action: obj(
        {
          link: code("txn", "It is this transaction"),
          create_new: bool("It is a new transaction"),
          dismiss: bool("Nothing to do (voids an orphaned transaction)"),
          not_a_transaction: bool("The message isn't a transaction"),
          card: obj({ account_code: ACCOUNT }, ["account_code"], "The unknown card belongs to this account"),
          supersede: code("stm", "The newer statement replaces this one"),
        },
        [],
        "The answer: one field only",
      ),
    },
    ["review_code", "action"],
    "destructive",
  ],
  ["retry_unreadable_sms", "Read a message again", "Ask for an unreadable bank message to be read again.", {
    review_code: code("rev", "Review code, from list_reviews"),
  }, ["review_code"]],
  [
    "decide_sms_format",
    "Accept a message format",
    "Accept or reject the format proposed for an unreadable bank message. Its wording is not shown here: the person should look at it under Review in the app first.",
    {
      template_code: str("Template code, from list_reviews", { pattern: "^[a-z]{2,4}_[0-9a-z]{26}$" }),
      accept: bool("Accept or reject"),
    },
    ["template_code", "accept"],
    "destructive",
  ],
  ["retry_documents", "Read documents again", "Queue documents to be read again.", {
    doc_codes: list(code("doc", "Document code"), "Documents, from list_documents", 200),
  }, ["doc_codes"]],
  ["rename_ledger", "Rename the ledger", "Change the ledger's name.", {
    name: str("Name", { minLength: 1, maxLength: 80 }),
  }, ["name"]],
];

function build(
  [name, title, description, properties = {}, required = []]: Def,
  write: boolean,
  destructive: boolean,
): Tool {
  const props: Record<string, Schema> = { ...properties };
  const req = [...required];
  if (write) {
    props.idempotency_key = str(
      "A new random id for this change. Send the same one if you retry, and it won't be applied twice",
      { pattern: "^[A-Za-z0-9_-]{8,80}$" },
    );
  }
  if (destructive) {
    props.confirm = bool("true, only once the person has agreed to this exact change");
    req.push("confirm");
  }
  return { name, title, description, write, destructive, input: obj(props, req) };
}

export const TOOLS: Tool[] = [
  ...READS.map((d) => build(d, false, false)),
  ...WRITES.map((d) => build(d as Def, true, d[5] === "destructive")),
];
export const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/** JSON Schema as clients expect it (`nullable` becomes a type union). */
export function jsonSchema(s: Schema): Record<string, unknown> {
  const { nullable, items, properties, ...rest } = s;
  return {
    ...rest,
    ...(nullable ? { type: [s.type, "null"] } : {}),
    ...(items ? { items: jsonSchema(items) } : {}),
    ...(properties
      ? { properties: Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, jsonSchema(v)])) }
      : {}),
  };
}

/** What is wrong with a value, in words a model can act on; null when it fits. */
export function problem(s: Schema, v: unknown, at = "arguments"): string | null {
  if (v === null) return s.nullable ? null : `${at} can't be null`;
  switch (s.type) {
    case "string":
      if (typeof v !== "string") return `${at} must be a string`;
      if (v.includes("\0")) return `${at} contains an unusable character`;
      if (s.enum && !s.enum.includes(v)) return `${at} must be one of: ${s.enum.join(", ")}`;
      if (v.length < (s.minLength ?? 0)) return `${at} can't be empty`;
      if (v.length > (s.maxLength ?? 200)) return `${at} is longer than ${s.maxLength ?? 200} characters`;
      if (s.pattern && !new RegExp(s.pattern).test(v)) {
        return `${at} has the wrong format (${s.description ?? s.pattern})`;
      }
      return null;
    case "integer":
      if (typeof v !== "number" || !Number.isSafeInteger(v)) return `${at} must be a whole number`;
      if (v < (s.minimum ?? -Infinity) || v > (s.maximum ?? Infinity)) {
        return `${at} must be ${s.minimum} to ${s.maximum}`;
      }
      return null;
    case "boolean":
      return typeof v === "boolean" ? null : `${at} must be true or false`;
    case "array": {
      if (!Array.isArray(v)) return `${at} must be a list`;
      if (v.length < (s.minItems ?? 0) || v.length > (s.maxItems ?? 200)) {
        return `${at} must have ${s.minItems ?? 0} to ${s.maxItems ?? 200} items`;
      }
      for (const [i, x] of v.entries()) {
        const p = problem(s.items!, x, `${at}[${i}]`);
        if (p) return p;
      }
      return null;
    }
    case "object": {
      if (typeof v !== "object" || Array.isArray(v)) return `${at} must be an object`;
      const o = v as Record<string, unknown>;
      for (const k of s.required ?? []) if (!Object.hasOwn(o, k)) return `${at}.${k} is required`;
      for (const [k, x] of Object.entries(o)) {
        if (!Object.hasOwn(s.properties ?? {}, k)) return `${at}.${k} is not a field of this tool`;
        const p = problem(s.properties![k], x, `${at}.${k}`);
        if (p) return p;
      }
      return null;
    }
  }
}
