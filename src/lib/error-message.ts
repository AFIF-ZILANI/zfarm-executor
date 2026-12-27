/**
 * Turns what the server (or the network) says into a sentence a farm worker can act on. The server's
 * own business-rule messages ("Only 3 bottles left in this lot") are already written for people and
 * pass through; its generic ones ("Validation failed", "batch_code already in use") are rewritten.
 * ApiError runs every message through this, so every alert, form and screen says the same thing.
 * Ported from web/src/lib/error-message.ts (separate repo); keep the wording in step.
 */

/** Database/API names people never see, in the words the app uses. Anything else is just tidied up. */
const NAMES: Record<string, string> = {
  PaymentInstrument: 'farm account',
  instrument: 'farm account',
  paid_from_instrument_id: 'account it was paid from',
  paid_to_instrument_id: 'account the money went into',
  from_instrument_id: 'account it was paid from',
  to_instrument_id: 'account the money went into',
  StockUnit: 'QR code',
  EmployeeTaskAssignment: 'task',
  Task: 'task type',
  ItemUnit: 'unit',
  mobile: 'mobile number',
  invoice_no: 'invoice number',
  label: 'name',
  number: 'house number',
};

/** "purchase_item_id" -> "purchase item", "items.0.unit_price" -> "line 1 unit price". */
function fieldLabel(key: string): string {
  const parts = key.split('.');
  const last = parts.at(-1) ?? key;
  const index = parts.find((p) => /^\d+$/.test(p));
  const base =
    NAMES[last] ??
    last
      .replace(/_id$/, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .toLowerCase();
  return index !== undefined ? `line ${Number(index) + 1} ${base}` : base;
}

/** Zod's stock wording ("Expected number, received nan") as plain words; our own schema messages pass. */
export function friendlyFieldMessage(message: string): string {
  const m = message.trim();
  if (/^required$/i.test(m) || /received undefined|received null/i.test(m)) return 'is required';
  if (/expected number|received nan|invalid number/i.test(m)) return 'must be a number';
  if (/invalid (uuid|cuid|id)/i.test(m) || /invalid enum value|invalid option|invalid input: expected one of/i.test(m))
    return "isn't one of the choices. Pick it again";
  if (/invalid date|invalid datetime/i.test(m)) return "isn't a valid date";
  if (/invalid email/i.test(m)) return "isn't a valid email address";
  if (/too small|greater than/i.test(m)) return 'is too small';
  if (/too big|less than/i.test(m)) return 'is too big';
  if (/^(expected|invalid input)/i.test(m)) return "isn't valid";
  return m;
}

/** Describes the HTTP failure rather than the farm problem. */
const GENERIC = /^(request failed|an unexpected error|internal server error|(bad request|forbidden|insufficient permissions)$)/i;

type ErrorParts = { status: number; detail: string; fields?: Record<string, string> };

export function friendlyErrorMessage({ status, detail, fields }: ErrorParts): string {
  const d = (detail ?? '').trim();
  const generic = !d || GENERIC.test(d);

  if (status === 0) return "Can't reach the server. Check your internet connection and try again.";
  if (status === 401)
    return generic || /^(authentication required|unauthorized)$/i.test(d) ? 'Your session has ended. Sign in again to continue.' : d;
  if (status === 403) return generic ? "You don't have permission to do that. Ask your manager if you need it." : d;
  // The login lockout sends its own sentence; the global limiter sends a bare "Too many requests".
  if (status === 429)
    return generic || /^too many requests\b/i.test(d) ? 'Too many requests in a short time. Wait a minute, then try again.' : d;
  if (status === 502 || status === 504) return "The server didn't answer in time. Wait a moment and try again.";
  if (status >= 500)
    return status === 503 && !generic
      ? d
      : "Something went wrong on the server, so this didn't go through. Try again, and if it keeps happening, tell your manager.";

  if (status === 400 && /^validation failed$/i.test(d)) {
    const first = Object.entries(fields ?? {}).find(([k]) => k !== '_root');
    if (first) {
      const [key, raw] = first;
      const friendly = friendlyFieldMessage(raw);
      const label = fieldLabel(key);
      // Our own schema messages are sentences ("Must be positive") that still need the field named; Zod's are fragments.
      return friendly === raw.trim()
        ? `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${friendly}`
        : `Check the ${label}: it ${friendly}.`;
    }
    if (fields?._root) return friendlyFieldMessage(fields._root);
    return "Some details aren't filled in correctly. Check the form and try again.";
  }

  // Only the database's column names ("batch_code", "a, b"): "This unit is already in use" is already plain.
  const alreadyUsed = d.match(/^([a-z_]+(?:, [a-z_]+)*) already in use$/);
  if (alreadyUsed) {
    const names = alreadyUsed[1].split(', ').filter((n) => n !== 'field').map(fieldLabel);
    return names.length
      ? `That ${names.join(' and ')} is already used by another record. Use a different one.`
      : 'Something with these details already exists. Change it and try again.';
  }
  if (/does not reference an existing record|related record referenced in this request does not exist/i.test(d))
    return 'Something you picked no longer exists. Go back, open this again and pick another.';
  if (/^Route [A-Z]+ \S+ not found$/.test(d)) return "The server doesn't support this yet. Check for an app update, or tell your manager.";

  const missing = d.match(/^([A-Za-z ]+) not found$/);
  if (missing) {
    const name = missing[1].includes(' ') ? missing[1].toLowerCase() : fieldLabel(missing[1]);
    return `This ${name} doesn't exist any more. It may have been removed.`;
  }

  if (generic) {
    if (status === 404) return "We couldn't find that. It may have been removed.";
    if (status === 409) return 'This changed since you opened it. Go back, open it again and retry.';
    return "That didn't go through. Check the details and try again.";
  }
  return d.replace(/^StockUnit\b/, 'This pack').replace(/\bis not RUNNING\b/, "isn't running");
}
