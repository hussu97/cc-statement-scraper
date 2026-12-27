// The second layer of masking (docs/mcp.md). The database masks every result before it leaves
// (private.mcp_mask); this runs the same free-text rules again on the way out, so a mistake in one
// still can't show a whole card or account number. maskText is SQL's rule list: keep the two the same.

const EXEMPT = [/^[a-z]{2,4}_[0-9a-z]{26}$/, /^-?[0-9]{1,8}\.[0-9]{1,8}$/, /^-?[0-9]{1,12}\.[0-9]{1,2}$/];
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
/** Dates, times and amounts: set aside before looking for numbers. */
const PLAIN =
  /(?<![0-9])(?:(?:19|20)[0-9]{2}[-/.][0-9]{1,2}[-/.][0-9]{1,2}|[0-9]{1,2}[-/.][0-9]{1,2}[-/.](?:19|20)[0-9]{2}|[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\.[0-9]{1,6})?|[0-9]{1,3}(?:,[0-9]{3}){1,2}(?:\.[0-9]{1,2})?|[0-9]{1,7}\.[0-9]{2})(?![0-9])/g;
const IBAN = /(?<![A-Za-z0-9])[A-Za-z]{2}[0-9]{2}(?:[^A-Za-z0-9\uE000-\uE009]{0,3}[A-Za-z0-9]){11,30}(?![A-Za-z0-9])/g;
const RUN = /(?<![0-9])[0-9](?:[^A-Za-z0-9\uE000-\uE009]{0,3}[0-9]){7,}(?![0-9])/g;

const digitsOf = (t: string) => t.replace(/[^0-9]/g, "");
const last4 = (t: string) => digitsOf(t).slice(-4);

/** Arabic, Persian, Devanagari and full-width digits as 0-9. */
const asciiDigits = (t: string) =>
  t.replace(
    /[٠-٩۰-۹०-९０-９]/g,
    (c) => String.fromCharCode(48 + "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹०१२३४५६७८९０１２３４５６７８９".indexOf(c) % 10),
  );

export function maskText(raw: string): string {
  const t = asciiDigits(raw);
  if (digitsOf(t).length < 6 || EXEMPT.some((r) => r.test(t))) return t;
  return t
    // half-masked by the bank, but still showing its first digits
    .replace(
      /[0-9]{4}(?:[ \u00a0-]?[0-9]{2,4}){0,2}[ \u00a0-]?[*xX•#]{2,}[*xX•# \u00a0-]*([0-9]{2,4})?/g,
      (_m, last?: string) => `•••• ${last ?? ""}`,
    )
    .replace(/[0-9]{4}(?:[ \u00a0-]?[0-9]{2,4}){0,2}[ \u00a0]?[.…_-]{2,}[.…_ \u00a0-]*([0-9]{4})(?![0-9])/g, "•••• $1")
    .replace(/[0-9]{4,8}([^A-Za-z0-9]{0,3}(?:ending|ends|last)[^0-9]{0,12}[0-9]{4})(?![0-9])/gi, "••••$1")
    .replace(PLAIN, (m) => m.replace(/[0-9]/g, (d) => String.fromCharCode(0xe000 + Number(d))))
    // up to its last digit: what follows is the next word
    .replace(IBAN, (m) => digitsOf(m).length >= 10 ? `•••• ${last4(m)}${/[^0-9]*$/.exec(m)![0]}` : m)
    .replace(RUN, (m) => {
      const d = digitsOf(m);
      return d.length >= 9 || (d === m && !/^(19|20)/.test(m) && !/(19|20)[0-9]{2}$/.test(m))
        ? `•••• ${d.slice(-4)}`
        : m;
    })
    .replace(/[\uE000-\uE009]/g, (c) => String(c.charCodeAt(0) - 0xe000));
}

const FORBIDDEN_KEY =
  /(^|_)(password|passcode|secret|cvv|cvc|otp|pin|cid|token|token_hash|api_key|storage_path|first6|body_pattern|parse_error)($|_)/i;

export function maskJson(v: unknown): unknown {
  if (typeof v === "string") return maskText(v);
  if (typeof v === "number") {
    return Number.isInteger(v) && Math.abs(v) >= 1e8 ? `•••• ${String(BigInt(v)).slice(-4)}` : v;
  }
  if (Array.isArray(v)) return v.map(maskJson);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (k !== "color_token" && FORBIDDEN_KEY.test(k)) continue;
      out[maskText(k)] = /(^|_)isin$/.test(k) && typeof x === "string" && ISIN.test(x) ? x : maskJson(x);
    }
    return out;
  }
  return v;
}

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

const NUMBER = /(?<![0-9])[0-9](?:[^A-Za-z0-9]{0,3}[0-9]){12,18}(?![0-9])/g;

/** A whole card number or IBAN anywhere in what was sent: refused, so it is never stored. */
export function carriesAccountNumber(raw: unknown): boolean {
  const v = typeof raw === "string" ? asciiDigits(raw) : raw;
  if (typeof v === "string") {
    if ([...v.matchAll(IBAN)].some((m) => digitsOf(m[0]).length >= 12)) return true;
    return [...v.matchAll(NUMBER)].some((m) => luhn(digitsOf(m[0])));
  }
  if (Array.isArray(v)) return v.some(carriesAccountNumber);
  return !!v && typeof v === "object" && Object.values(v).some(carriesAccountNumber);
}
