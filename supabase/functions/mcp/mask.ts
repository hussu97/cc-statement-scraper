// The second layer of masking (docs/mcp.md). The database masks every result before it leaves
// (private.mcp_mask); this runs the same free-text rules again on the way out, so a mistake in one
// still can't show a whole card or account number. maskText is SQL's rule list: keep the two the same.

const EXEMPT = [/^[a-z]{2,4}_[0-9a-z]{26}$/, /^-?[0-9]{1,12}\.[0-9]+$/];
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

/** Arabic, Persian and full-width digits as 0-9. */
const asciiDigits = (t: string) =>
  t.replace(/[٠-٩۰-۹０-９]/g, (c) => String.fromCharCode(48 + ((c.charCodeAt(0) & 0xf) % 10)));

export function maskText(raw: string): string {
  const t = asciiDigits(raw);
  if (!/[0-9]{2}/.test(t) || EXEMPT.some((r) => r.test(t))) return t;
  return t
    .replace(/(?<![A-Za-z0-9])[A-Z]{2}[0-9]{2}[A-Z0-9]{7,26}([A-Z0-9]{4})(?![A-Za-z0-9])/g, "•••• $1")
    .replace(
      /(?<![A-Za-z0-9])[A-Z]{2}[0-9]{2}(?:[ \u00a0_/–-]{1,2}[A-Z0-9]{4}){3,7}(?:[ \u00a0_/–-]{1,2}[A-Z0-9]{1,3})?(?![A-Za-z0-9])/g,
      "••••",
    )
    .replace(
      /[0-9]{4}(?:[ \u00a0-]?[0-9]{2,4}){0,2}[ \u00a0-]?[*xX•#]{2,}[*xX•# \u00a0-]*([0-9]{2,4})?/g,
      (_m, last?: string) => `•••• ${last ?? ""}`,
    )
    .replace(/(?<![0-9])(?:[0-9][ \u00a0._/–-]{0,2}){9,15}([0-9]{4})(?![0-9])/g, "•••• $1")
    .replace(/(?<![0-9])(?:[0-9][ \u00a0-]?){7,8}([0-9]{4})(?![0-9])/g, "•••• $1")
    .replace(/(?<![0-9])[0-9]{5,}([0-9]{4})(?![0-9])/g, "•••• $1");
}

const FORBIDDEN_KEY =
  /(^|_)(password|passcode|secret|cvv|cvc|otp|pin|cid|token|token_hash|api_key|storage_path|first6)($|_)/i;

export function maskJson(v: unknown): unknown {
  if (typeof v === "string") return maskText(v);
  if (Array.isArray(v)) return v.map(maskJson);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (k !== "color_token" && FORBIDDEN_KEY.test(k)) continue;
      out[k] = /(^|_)isin$/.test(k) && typeof x === "string" && ISIN.test(x) ? x : maskJson(x);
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

/** A whole card number or IBAN anywhere in what was sent: refused, so it is never stored. */
export function carriesAccountNumber(raw: unknown): boolean {
  const v = typeof raw === "string" ? asciiDigits(raw) : raw;
  if (typeof v === "string") {
    if (/\b[A-Z]{2}[0-9]{2}(?:[ -]?[A-Z0-9]{4}){3,7}(?:[ -]?[A-Z0-9]{1,3})?\b/.test(v)) return true;
    return [...v.matchAll(/(?<![0-9])[0-9](?:[ \u00a0._/–-]{0,2}[0-9]){12,18}(?![0-9])/g)].some((m) =>
      luhn(m[0].replace(/\D/g, ""))
    );
  }
  if (Array.isArray(v)) return v.some(carriesAccountNumber);
  return !!v && typeof v === "object" && Object.values(v).some(carriesAccountNumber);
}
