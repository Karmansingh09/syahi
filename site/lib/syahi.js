// Syahi: find personal details in a paper, black them out, and put them back later.
//
//   mask(text)            -> { safe, keys, spans }   safe is what the AI may see
//   restore(answer, keys) -> the answer with the real details back
//   leaks(safe)           -> details still visible in the safe copy (should be none)
//
// Plain text in, plain text out. No network, no storage: the list of real
// values ("keys") lives only in whatever calls this.

// ───────────────────────────── checksums ─────────────────────────
// A 12-digit number is only called an Aadhaar if its last digit is the right
// check digit. The same goes for cards (Luhn) and GST numbers.

const V_D = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]];
const V_P = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]];
const V_INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

export function verhoeff(digits) {
  let c = 0;
  const d = String(digits).split('').reverse().map(Number);
  for (let i = 0; i < d.length; i++) c = V_D[c][V_P[i % 8][d[i]]];
  return c === 0;
}

/** The check digit that makes `digits` + it pass. Used to build sample numbers. */
export function verhoeffDigit(digits) {
  let c = 0;
  const d = String(digits).split('').reverse().map(Number);
  for (let i = 0; i < d.length; i++) c = V_D[c][V_P[(i + 1) % 8][d[i]]];
  return V_INV[c];
}

export function luhn(digits) {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return digits.length > 0 && sum % 10 === 0;
}

const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function gstinCheck(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
}
export const gstinValid = (s) => /^[0-9A-Z]{15}$/.test(s) && gstinCheck(s) === s[14];

// ───────────────────────────── what to look for ──────────────────

export const GROUPS = {
  names: 'Names',
  contact: 'Phone and email',
  ids: 'Government IDs',
  money: 'Bank and payment',
  place: 'Address and PIN code',
  dates: 'Date of birth',
  custom: 'Hidden by you',
};

// type -> [group, word used in the placeholder, plain name]
export const TYPES = {
  person: ['names', 'PERSON', 'Name'],
  phone: ['contact', 'PHONE', 'Phone number'],
  email: ['contact', 'EMAIL', 'Email'],
  aadhaar: ['ids', 'AADHAAR', 'Aadhaar number'],
  pan: ['ids', 'PAN', 'PAN'],
  gstin: ['ids', 'GSTIN', 'GST number'],
  voter: ['ids', 'VOTER_ID', 'Voter ID'],
  vehicle: ['ids', 'VEHICLE', 'Vehicle number'],
  idnum: ['ids', 'NUMBER', 'Long number'],
  card: ['money', 'CARD', 'Card number'],
  account: ['money', 'ACCOUNT', 'Bank account'],
  ifsc: ['money', 'IFSC', 'IFSC code'],
  upi: ['money', 'UPI', 'UPI ID'],
  address: ['place', 'ADDRESS', 'Address'],
  pin: ['place', 'PIN', 'PIN code'],
  dob: ['dates', 'DOB', 'Date of birth'],
  custom: ['custom', 'HIDDEN', 'Hidden by you'],
};

const UPI_HANDLES = 'okaxis|oksbi|okhdfcbank|okicici|ybl|ibl|axl|paytm|upi|apl|yapl|sbi|icici|hdfcbank|axisbank|kotak|barodampay|pnb|idfcbank|fbl|jupiteraxis|naviaxis|ptyes|ptsbi|ptaxis|pthdfc|airtel|freecharge|slice|oneyes|waaxis|wahdfcbank|wasbi|abfspay|timecosmos|rapl|pingpay|ikwik';
const TITLE = '(?:Mr|Mrs|Ms|Miss|Dr|Shri|Smt|Sri|Kumari|Km|Prof|Adv)\\.?';
const WORD = "[A-Z][a-zA-Z'’]+";
const NAME = `${WORD}(?:[ \\t]+(?:${WORD}|[A-Z]\\.?)){0,3}`;
const DATE = '(?:\\d{1,2}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th)?[ \\-](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?,?[ \\-]\\d{2,4})';

// Capitalised words that are never part of a person's name on a form.
const NOT_NAME = new Set(('age sex gender date dob male female address phone mobile email id no number ref lab uhid mrn sample collected reported bank hospital clinic laboratory report the and of for to sir madam customer team all valued user member account holder name patient doctor branch india limited ltd pvt private road street nagar department dept test result results unit units value range reference normal high low room ward bed bill invoice amount total rs inr pan aadhaar gst gstin ifsc upi pin code state city district tehsil taluka village post near opp flat house plot sector block floor contact tel fax web www yours faithfully sincerely regards thanks thank dear subject sub re note status type class section relation father mother husband wife spouse nominee son daughter care tenant landlord owner applicant employee student consultant referred by years year yrs months days').split(' '));

const clean = (s) => s.replace(/\s+/g, ' ').trim();

/** Every personal detail found in `text`, as non-overlapping spans in order. */
export function find(text, opts = {}) {
  const off = new Set(opts.off || []);       // groups switched off
  const keep = new Set((opts.keep || []).map((s) => s.toLowerCase())); // values the person chose to show
  const found = [];
  const add = (start, end, type, rank, note = '') => {
    if (end <= start) return;
    const value = text.slice(start, end);
    if (!value.trim() || keep.has(value.toLowerCase())) return;
    if (off.has(TYPES[type][0])) return;
    found.push({ start, end, type, rank, value, note });
  };
  const each = (re, fn) => { for (const m of text.matchAll(re)) fn(m, m.index); };
  /** Position of capture group `g` inside match `m` (the last occurrence, since labels come first). */
  const at = (m, g) => m.index + m[0].lastIndexOf(m[g]);

  // ── contact
  each(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, (m, i) => add(i, i + m[0].length, 'email', 9));
  each(new RegExp(`\\b[A-Za-z0-9._-]{2,}@(?:${UPI_HANDLES})\\b(?!\\.[A-Za-z])`, 'gi'), (m, i) => add(i, i + m[0].length, 'upi', 9, 'known UPI handle'));
  each(/(?<![\dA-Za-z])(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g, (m, i) => add(i, i + m[0].length, 'phone', 6));

  // ── government IDs
  each(/(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g, (m, i) => {
    if (verhoeff(m[0].replace(/\D/g, ''))) add(i, i + m[0].length, 'aadhaar', 10, 'check digit is correct');
  });
  each(/\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/g, (m, i) => add(i, i + 10, 'pan', 9, 'PAN layout'));
  each(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, (m, i) => { if (gstinValid(m[0])) add(i, i + 15, 'gstin', 11, 'check character is correct'); });
  each(/\b[A-Z]{3}\d{7}\b/g, (m, i) => add(i, i + 10, 'voter', 7, 'voter ID layout'));
  each(/\b[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4}\b/g, (m, i) => add(i, i + m[0].length, 'vehicle', 7, 'vehicle number layout'));

  // ── money
  each(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, (m, i) => { if (luhn(m[0].replace(/\D/g, ''))) add(i, i + m[0].length, 'card', 8, 'check digit is correct'); });
  each(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, (m, i) => add(i, i + 11, 'ifsc', 8, 'IFSC layout'));
  each(/(?:a\/c|acct?|account)(?:\s*(?:no|number|num))?\.?\s*[:#-]?\s*(\d[\d -]{7,20}\d)/gi, (m) => add(at(m, 1), at(m, 1) + m[1].length, 'account', 9, 'follows the word "account"'));

  // ── anything else that is a long run of digits (IDs, reference numbers)
  each(/(?<![\d.,])\d{9,}(?![\d.,]\d)/g, (m, i) => add(i, i + m[0].length, 'idnum', 2, 'nine or more digits'));

  // ── place
  each(/(?:^|\n)[ \t]*(?:(?:residential|permanent|present|postal|home|office)\s+)?(?:address|addr|residence|residing\s+at|r\/o)[ \t]*[:\-–][ \t]*([^\n]{6,200})/gi, (m) => add(at(m, 1), at(m, 1) + m[1].trimEnd().length, 'address', 12, 'follows the word "address"'));
  each(/(?:pin\s*code|pincode|pin|postal\s+code)\s*[:\-–]?\s*([1-9]\d{2}\s?\d{3})(?!\d)/gi, (m) => add(at(m, 1), at(m, 1) + m[1].length, 'pin', 7, 'follows the word "PIN"'));
  each(/[A-Za-z]{3,}\s*[-–,]\s*([1-9]\d{5})(?!\d)/g, (m) => add(at(m, 1), at(m, 1) + 6, 'pin', 5, 'six digits after a place name'));

  // ── dates of birth
  each(new RegExp(`(?:d\\.?\\s?o\\.?\\s?b\\.?|date\\s+of\\s+birth|born\\s+on|birth\\s+date)\\s*[:\\-–]?\\s*(${DATE})`, 'gi'), (m) => add(at(m, 1), at(m, 1) + m[1].length, 'dob', 9, 'follows "date of birth"'));

  // ── names: found by the words around them, then hidden everywhere they recur
  const names = [];
  const takeName = (raw, start, note) => {
    let words = raw.split(/[ \t]+/);
    let from = start;
    while (words.length && (NOT_NAME.has(words[0].toLowerCase().replace(/\.$/, '')) || new RegExp(`^${TITLE}$`).test(words[0]))) { from += words[0].length + 1; words.shift(); }
    const cut = words.findIndex((w) => NOT_NAME.has(w.toLowerCase().replace(/[.:]$/, '')));
    if (cut >= 0) words = words.slice(0, cut);
    while (words.length && words[words.length - 1].replace(/\./g, '').length < 2) words.pop();
    if (!words.length) return;
    const value = words.join(' ');
    if (value.replace(/[^A-Za-z]/g, '').length < 3) return;
    const real = text.indexOf(value, from);
    if (real < 0 || real > from + 12) return;
    names.push(value);
    add(real, real + value.length, 'person', 10, note);
  };
  const LABEL = "(?:patient(?:'s)?\\s+name|name\\s+of\\s+(?:the\\s+)?[a-z ]{3,24}|account\\s+holder(?:'s)?(?:\\s+name)?|customer\\s+name|full\\s+name|(?:father|mother|husband|spouse|guardian)(?:'s)?\\s+name|nominee(?:\\s+name)?|name|patient|tenant|landlord|lessor|lessee|owner|applicant|complainant|referred\\s+by|ref\\.?\\s*by|consultant|doctor|signed\\s+by|contact\\s+person)";
  each(new RegExp(`(?:^|[\\n.;,|(]|\\s{2,})[ \\t]*${LABEL}[ \\t]*[:\\-–][ \\t]*((?:${TITLE}[ \\t]+)?${NAME})`, 'gi'), (m) => takeName(m[1], at(m, 1), 'follows a "name" label'));
  each(new RegExp(`\\b${TITLE}[ \\t]+(${NAME})`, 'g'), (m) => takeName(m[1], at(m, 1), 'follows a title such as Mr or Dr'));
  each(new RegExp(`\\b(?:[Mm]y name is|[Mm]yself|I,|[Tt]he undersigned,?)[ \\t]+((?:${TITLE}[ \\t]+)?${NAME})`, 'g'), (m) => takeName(m[1], at(m, 1), 'follows "my name is"'));
  each(new RegExp(`\\bI am[ \\t]+((?:${TITLE}[ \\t]+)?${WORD}[ \\t]+${WORD}(?:[ \\t]+${WORD})?)`, 'g'), (m) => takeName(m[1], at(m, 1), 'follows "I am"'));
  each(new RegExp(`\\b(?:S\\/o|D\\/o|W\\/o|C\\/o|son\\s+of|daughter\\s+of|wife\\s+of|husband\\s+of)[ \\t]+((?:${TITLE}[ \\t]+)?${NAME})`, 'gi'), (m) => takeName(m[1], at(m, 1), 'follows "son of" or similar'));
  each(new RegExp(`(?:^|\\n)[ \\t]*(?:Dear|Hi|Hello|Respected|Namaste)[ \\t]+((?:${TITLE}[ \\t]+)?${NAME})`, 'g'), (m) => takeName(m[1], at(m, 1), 'follows a greeting'));
  each(new RegExp(`(?:regards|sincerely|faithfully|thanking\\s+you|thanks|truly)[,.]?[ \\t]*\\n+[ \\t]*((?:${TITLE}[ \\t]+)?${NAME})[ \\t]*(?=\\n|$)`, 'gi'), (m) => takeName(m[1], at(m, 1), 'signs the letter'));

  const known = new Map(); // lower-case surface -> note
  for (const n of names) {
    known.set(n.toLowerCase(), 'same name as above');
    for (const part of n.split(' ')) if (part.replace(/\W/g, '').length >= 3 && !NOT_NAME.has(part.toLowerCase())) known.set(part.toLowerCase(), 'part of a name above');
  }
  for (const term of opts.extra || []) if (clean(term).length >= 2) known.set(clean(term).toLowerCase(), 'custom');
  for (const [term, note] of [...known].sort((a, b) => b[0].length - a[0].length)) {
    const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
    each(new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, 'gi'), (m, i) => {
      if (note === 'custom') add(i, i + m[0].length, 'custom', 20, 'you chose to hide this');
      else if (/[A-Z]/.test(m[0][0])) add(i, i + m[0].length, 'person', note === 'same name as above' ? 9 : 4, note);
    });
  }

  // Keep the strongest claim where two overlap, then the longer one.
  found.sort((a, b) => b.rank - a.rank || (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const taken = [];
  for (const s of found) if (!taken.some((x) => s.start < x.end && x.start < s.end)) taken.push(s);
  return taken.sort((a, b) => a.start - b.start);
}

// ───────────────────────────── black out, and put back ───────────

/**
 * Replace every detail with a placeholder such as [PERSON_1] or [PHONE_2].
 * The same value always gets the same placeholder, so the AI can still follow
 * who is who. Another spelling of person 1 (first name only, capitals) becomes
 * [PERSON_1_B], so the original text can be rebuilt exactly.
 */
export function mask(text, opts = {}) {
  const spans = find(text, opts);
  const keys = [];
  const byValue = new Map();
  const counts = {};
  const people = []; // [{ n, full }]
  let safe = '';
  let at = 0;
  for (const s of spans) {
    let key = byValue.get(`${s.type}:${s.value}`);
    if (!key) {
      const word = TYPES[s.type][1];
      let token;
      if (s.type === 'person') {
        const low = clean(s.value).toLowerCase();
        const mine = low.split(' ');
        // Same person only if one spelling is wholly inside the other ("Kavya" in "Kavya Reddy").
        // A shared surname alone is a relative, not the same person.
        let who = people.find((p) => { const theirs = p.full.split(' '); return mine.every((w) => theirs.includes(w)) || theirs.every((w) => mine.includes(w)); });
        if (!who) { who = { n: people.length + 1, full: low, forms: 0 }; people.push(who); }
        if (mine.length > who.full.split(' ').length) who.full = low;
        token = who.forms === 0 ? `[${word}_${who.n}]` : `[${word}_${who.n}_${String.fromCharCode(65 + Math.min(25, who.forms))}]`;
        who.forms += 1;
      } else {
        counts[word] = (counts[word] || 0) + 1;
        token = `[${word}_${counts[word]}]`;
      }
      key = { token, real: s.value, type: s.type, group: TYPES[s.type][0], note: s.note, times: 0 };
      keys.push(key);
      byValue.set(`${s.type}:${s.value}`, key);
    }
    key.times += 1;
    s.token = key.token;
    safe += text.slice(at, s.start) + key.token;
    at = s.end;
  }
  safe += text.slice(at);
  return { safe, keys, spans };
}

const TOKEN_WORDS = [...new Set(Object.values(TYPES).map((t) => t[1]))].sort((a, b) => b.length - a.length).join('|');
const TOKEN_RE = new RegExp(`\\[\\s*(${TOKEN_WORDS})[ _-]?(\\d+)(?:[ _-]?([A-Z]))?\\s*\\]|\\b(${TOKEN_WORDS})_(\\d+)(?:_([A-Z]))?\\b`, 'gi');

/** Put the real values back into text that came from the AI. Returns { text, restored, unknown }. */
export function restore(answer, keys) {
  const table = new Map(keys.map((k) => [k.token.toUpperCase(), k.real]));
  let restored = 0;
  const unknown = new Set();
  const spans = [];
  let out = '';
  let last = 0;
  for (const m of String(answer).matchAll(TOKEN_RE)) {
    const word = (m[1] || m[4]).toUpperCase();
    const n = m[2] || m[5];
    const form = (m[3] || m[6] || '').toUpperCase();
    const real = table.get(`[${word}_${n}${form ? `_${form}` : ''}]`) ?? (form ? undefined : undefined);
    out += answer.slice(last, m.index);
    if (real === undefined) { unknown.add(m[0]); out += m[0]; }
    else { spans.push({ start: out.length, end: out.length + real.length }); out += real; restored += 1; }
    last = m.index + m[0].length;
  }
  out += String(answer).slice(last);
  return { text: out, restored, unknown: [...unknown], spans };
}

/** Details still readable in a safe copy. An empty list is the goal. */
export function leaks(safe, opts = {}) {
  return find(safe.replace(TOKEN_RE, ' § '), opts);
}

/** How many details of each group were hidden. */
export function tally(keys) {
  const out = {};
  for (const k of keys) out[k.group] = (out[k.group] || 0) + 1;
  return out;
}

// ───────────────────────────── checking the answer ───────────────
// An AI can state a result that was never in your paper. Every number in the
// answer is looked up in the paper; the ones that are not there are returned
// so the page can mark them. "Not in your paper" is not the same as "wrong":
// advice such as "within 7 days" is also a number the AI added.

const numbersIn = (text) => {
  const out = [];
  const blank = String(text).replace(TOKEN_RE, (m) => ' '.repeat(m.length));
  for (const m of blank.matchAll(/(?<![A-Za-z\d_])\d[\d,]*(?:\.\d+)?/g)) {
    let raw = m[0].replace(/,+$/, '');
    const value = String(Number(raw.replace(/,/g, '')));
    out.push({ start: m.index, end: m.index + raw.length, raw, value });
  }
  return out;
};

/** Numbers in `answer` that do not appear anywhere in `paper`. */
export function unsupportedNumbers(answer, paper) {
  const have = new Set(numbersIn(paper).map((n) => n.value));
  const text = String(answer);
  return numbersIn(text).filter((n) => {
    if (have.has(n.value)) return false;
    // "1." or "2)" at the start of a line is a list marker, not a claim.
    const lineStart = text.lastIndexOf('\n', n.start - 1) + 1;
    if (!text.slice(lineStart, n.start).trim() && /^[.)]\s/.test(text.slice(n.end, n.end + 2))) return false;
    return true;
  });
}
