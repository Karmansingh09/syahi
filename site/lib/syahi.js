// Syahi: find personal details in a paper, black them out, and put them back later.
//
//   mask(text)            -> { safe, keys, spans }   safe is what the AI may see
//   restore(answer, keys) -> the answer with the real details back
//   leaks(safe)           -> details still visible in the safe copy (should be none)
//
//   suspects(text)       -> words and numbers it did NOT hide but is unsure about
//
// Plain text in, plain text out. No network, no storage: the list of real
// values ("keys") lives only in whatever calls this.

import { FIRST, LAST } from './names.js';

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
  ids: 'ID numbers',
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
  idnum: ['ids', 'NUMBER', 'ID or long number'],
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
const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?';
const DATE = `(?:\\d{1,2}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th)?[ \\-]${MONTH},?[ \\-]\\d{2,4}|${MONTH}[ ]\\d{1,2}(?:st|nd|rd|th)?,?[ ]\\d{2,4}|\\d{8})`;
const RTO = 'AN|AP|AR|AS|BR|CG|CH|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TN|TR|TS|UK|UP|WB';

const words = (s) => new Set(s.trim().split(/\s+/));
// Capitalised words that are never part of a person's name on a form.
const NOT_NAME = words(`age sex gender date dob male female address phone mobile email id no number ref lab uhid mrn sample collected reported bank hospital clinic laboratory report the and of for to sir madam customer team all valued user member account holder name patient doctor branch india limited ltd pvt private road street nagar department dept test result results unit units value range reference normal high low room ward bed bill invoice amount total rs inr pan aadhaar aadhar gst gstin ifsc upi pin code state city district tehsil taluka village post near opp flat house plot sector block floor contact tel fax web www yours faithfully sincerely regards thanks thank dear subject sub re note status type class section relation father mother husband wife spouse nominee son daughter care tenant landlord owner applicant employee student consultant referred by years year yrs months days emp pt cc bcc from born birthday passport licence license policy barcode vid uan pf esi roll remarks attendant witness advocate deponent nurse insured assured life emergency birth population paracetamol`);
const TITLES = words('mr mrs ms miss dr shri smt sri kumari km prof adv fr rev sr sister capt col maj gen lt justice sardar late sardarni begum janab');
const DEGREES = words('mbbs md ms mch dm dnb bds mds frcs mrcp phd bsc msc ba ma bcom mcom btech mtech mba llb llm ca cs icwa bams bhms dgo dch bpt mpt');
const PLACES = words(`india bharat hindustan delhi mumbai kolkata chennai bengaluru bangalore hyderabad pune ahmedabad jaipur lucknow kanpur nagpur indore bhopal patna vadodara surat ludhiana agra nashik faridabad meerut rajkot varanasi srinagar amritsar allahabad prayagraj ranchi coimbatore jodhpur madurai raipur kota chandigarh guwahati mysore mysuru gurgaon gurugram noida thane goa kochi cochin thiruvananthapuram trivandrum visakhapatnam vizag mangalore dehradun shimla jammu udaipur jalandhar patiala mohali aligarh bhubaneswar cuttack nagar maharashtra karnataka kerala gujarat rajasthan punjab haryana bihar jharkhand odisha assam telangana uttarakhand himachal kashmir bengal tamil nadu andhra pradesh uttar madhya chhattisgarh sikkim manipur mizoram nagaland tripura meghalaya arunachal ladakh bandra andheri koramangala baner`);
// A word of this kind after a name makes the whole thing an organisation or a place, not a person.
const TAIL = words(`hospital hospitals clinic clinics laboratory laboratories labs pathlabs pathlab diagnostics diagnostic pharma pharmacy pharmaceuticals medical medicals medicare healthcare centre center institute university college school academy bank finance financial insurance assurance ltd limited pvt private llp inc corp corporation company enterprises industries traders stores store foods food motors services solutions technologies systems society trust foundation association agency court police office ministry government govt municipal council board authority airlines railways telecom
airtel auto steel sweets path maidan canteen diwas ratna handlooms payable receivable textiles jewellers bakery dairy cement power energy oil gas chemicals paints tyres cycles finserv capital securities mills works
road rd street lane marg nagar colony apartments apartment residency chs enclave vihar puram garden gardens park chowk bazaar bazar market complex tower towers heights plaza layout extension extn circle junction estate villa villas kunj niwas nivas bhavan bhawan sadan mahal township`);
// Capitalised words that start sentences or name things, but are not people.
const COMMON = words(`i a an we you he she it they this that these those there here my your our his her their its me us him them who what when where why how which if but or so yet as at in on with without within from by into over under after before during since until while because although though however therefore also then now today tomorrow yesterday please kindly note no yes not nil none na self same new old other others any some each every both many much more most few all only very just still again once twice
january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday mon tue wed thu fri sat sun
is are was were be been has have had do does did will would shall should can could may might must
haemoglobin hemoglobin hb hba1c wbc rbc platelet platelets count fasting glucose sugar vitamin serum ferritin tsh t3 t4 thyroid cholesterol hdl ldl vldl triglycerides creatinine urea bilirubin sgot sgpt alt ast alkaline phosphatase sodium potassium calcium iron total differential neutrophils lymphocytes eosinophils monocytes basophils esr crp urine blood pressure bp pulse weight height bmi ecg echo mri ct xray scan ultrasound diagnosis impression findings advice remarks comments summary history complaint complaints treatment medicine tablet capsule syrup injection dose dosage
stable critical available unavailable pending unknown confidential urgent important approved rejected paid unpaid due overdue active inactive positive negative reactive
manager officer director principal secretary president chairman chairperson registrar inspector constable superintendent commissioner collector magistrate judge clerk cashier accountant engineer professor teacher pathologist physician surgeon radiologist cardiologist dentist pharmacist technician receptionist supervisor executive assistant associate senior junior head chief general deputy additional authorised authorized signatory
agreement clause deed rent rental lease licence deposit security notice period party parties first second third schedule annexure whereas terms conditions payment receipt statement transaction debit credit balance transfer neft imps rtgs atm cheque loan emi interest salary basic allowance deduction gross net tax tds form application complaint request letter certificate memo order case fir act rule law
call ask tell meet contact send see take give avoid keep use check get make let go come bring pay sign fill attach submit visit refer review repeat continue stop start drink eat walk rest sleep apply write read
leave license holder joint claimant employer principal details particulars declaration undertaking affidavit verification occupation nationality religion caste category qualification experience designation grade analyst cardiology neurology orthopaedics pediatrics hindi english best good
thanking respected hello hi hey namaste dear greetings welcome sorry okay ok hai nahi kya mera meri mere naam aap hum main ji bhai bhaiya didi papa mummy uncle aunty beta
otp sms lab report reports page copy original duplicate office use signature sign stamp seal date time place tel ph mob website version final draft annexure enclosure enclosed ref reference dept unit ward room opd ipd icu ot`);

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bare = (tok) => tok.toLowerCase().replace(/['’]s$/, '').replace(/\.$/, '');
const isName = (w) => FIRST.has(w) || LAST.has(w);
const isStop = (w) => NOT_NAME.has(w) || TITLES.has(w) || DEGREES.has(w) || PLACES.has(w) || COMMON.has(w);

const TITLE_RE = '\\(?(?:Mr|Mrs|Ms|Miss|Dr|Shri|Smt|Sri|Kumari|Km|Prof|Adv|Fr|Rev|Sr|Sister|Capt|Col|Maj|Gen|Lt|Justice|Sardar|Late|Begum)\\.?\\)?';
// Labels after which a single unknown word is still accepted as a name.
const STRONG_LABEL = "(?:(?:given|middle|patient|customer|client|account|a\\/c|full|first|last|legal|emp|employee|staff|student|candidate|applicant|member|holder|insured|nominee|proposer|father|mother|husband|wife|spouse|guardian|parent|contact|doctor|tenant|landlord|owner|witness|beneficiary|payee)(?:'s)?\\s+name|name\\s+of\\s+(?:the\\s+)?[a-z ]{3,24}|account\\s+holder|surname|name|pt|employee|witness|principal|claimant|joint\\s+holder|holder|proposer|s\\/w\\/d\\s+of|s\\/d\\/w\\s+of|teacher|student|driver|consignee|consignor|sender|receiver|recipient|life\\s+assured|insured|nominee|father|mother|husband|wife|spouse|guardian|emergency\\s+contact|attendant|witness|deponent|advocate|signed\\s+by|referred\\s+by|ref\\.?\\s*by|contact\\s+person|complainant|applicant|tenant|landlord|lessor|lessee|owner|proposer|beneficiary|payee|guarantor|borrower)";
const WEAK_LABEL = '(?:patient|doctor|consultant|to|from|cc|attn|attention)';
const LABEL_TAIL = '(?:[ \\t]*\\d{1,2})?(?:[ \\t]*\\([^)\\n]{0,30}\\))?';
const NAMEISH = "(?:[a-z' ]{0,18}name|pt|life\\s+assured|nominee|father|mother|spouse|husband|wife|attendant|witness)";
const sepAfterLabel = '[ \\t]*(?:[:\\-–]|\\t| {2,})[ \\t]*';
const RX = {
  title: new RegExp(`(?<![A-Za-z])(?:${TITLE_RE}[ \\t]*)+$`),
  strong: new RegExp(`(?:^|[\\n.;,|(]|\\s{2,}|\\t)[ \\t]*${STRONG_LABEL}${LABEL_TAIL}${sepAfterLabel}$`, 'i'),
  weak: new RegExp(`(?:^|[\\n.;,|(]|\\s{2,}|\\t)[ \\t]*${WEAK_LABEL}[ \\t]*[:\\-–][ \\t]*$`, 'i'),
  nextLine: new RegExp(`(?:^|\\n)[ \\t]*${NAMEISH}[ \\t]*[:\\-–]?[ \\t]*\\n[ \\t]*$`, 'i'),
  relation: /(?:(?<![A-Za-z])(?:s\/o|d\/o|w\/o|c\/o|h\/o)|\b(?:son|daughter|wife|husband|widow|father|mother|brother|sister)\s+of)[ \t]+$/i,
  intro: /(?:\b(?:my name is|myself|mera naam|mera nam|ka naam|naam|the undersigned,?)|\bI,)[ \t]*$/i,
  iam: /\bI am[ \t]+$/,
  greeting: /(?:^|\n)[ \t]*(?:dear|hi|hello|hey|respected|namaste|namaskar)[ \t]+$/i,
  signoff: /(?:regards|sincerely|faithfully|thanking\s+you|thanks|truly|yours)[,.!]?[ \t]*\n+[ \t]*$/i,
  role: /(?<![A-Za-z])(?:witness|nurse|attendant|advocate|alias|deponent|accused|informant|named|called|sister|brother|bhai|friend|neighbour|neighbor|inspector|constable|driver|papa|mummy|husband|wife|son|daughter)[ \t]+$/i,
  one: /(?<![A-Za-z])one[ \t]+$/,
  honorific: /^[ \t]+(?:ji|bhai|bhaiya|didi|uncle|aunty|saab|sahab)\b/i,
};

const DEVA_DIGITS = '०१२३४५६७८९';
const TOKEN_WORDS = [...new Set(Object.values(TYPES).map((t) => t[1]))].sort((a, b) => b.length - a.length).map((w) => w.replace('_', '\\\\?[ _-]?')).join('|');
const TSEP = '(?:\\\\?[ _-])?';
const TOKEN_RE = new RegExp(`\\[\\s*(${TOKEN_WORDS})${TSEP}(\\d+)(?:${TSEP}([A-Z]))?\\s*(?:['’]s)?\\]|\\b(${TOKEN_WORDS})\\\\?_(\\d+)(?:\\\\?_([A-Z]))?\\b`, 'gi');

const MONEY_BEFORE = /(?:rs\.?|inr|₹|amount|amt|loan|salary|population|balance|worth|turnover|revenue|total|sum|price|cost|fee|premium)\W{0,3}$/i;

/** The work behind find() and suspects(). */
const THING = words('jayanti chaturthi puja pooja navami navratri yojana airport committee commission formula award awards sales classes effect international national rural mantri vidyut vitran nigam district allianz mcgraw kapital baat ki express ban scheme mission abhiyan festival mela stadium station employment guarantee act memorial foundation theorem law equation constant syndrome disease test scale method index prize medal trophy cup league express mail times chronicle institute mandal sabha samiti sangh parishad board corporation enterprises traders agencies motors electricals electronics');
const cache = new Map(); // the page asks several questions about the same text

function scan(text, opts = {}) {
  const cacheKey = `${JSON.stringify([opts.off || [], opts.keep || [], opts.extra || []])}\u0000${text}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const off = new Set(opts.off || []);       // groups switched off
  const keep = new Set((opts.keep || []).map((s) => s.toLowerCase())); // values the person chose to show
  // Hindi digits become 0-9 for matching. Same length, so positions still fit the original.
  const norm = text.replace(/[०-९]/g, (d) => String(DEVA_DIGITS.indexOf(d)));
  const found = [];
  const add = (start, end, type, rank, note = '', alias) => {
    if (end <= start) return;
    const value = text.slice(start, end);
    if (!/[\p{L}\p{N}]/u.test(value) || value.includes('§') || keep.has(value.toLowerCase())) return;
    if (off.has(TYPES[type][0])) return;
    found.push({ start, end, type, rank, value, note, alias });
  };
  const each = (re, fn) => { for (const m of norm.matchAll(re)) fn(m, m.index); };
  /** Position of capture group `g` inside match `m` (the last occurrence, since labels come first). */
  const at = (m, g) => m.index + m[0].lastIndexOf(m[g]);
  const digitsOf = (s) => s.replace(/\D/g, '');
  const before = (i, n = 24) => norm.slice(Math.max(0, i - n), i);

  // Text that already looks like one of our placeholders is hidden too, so putting back stays exact.
  each(new RegExp(`\\[\\s*(?:${TOKEN_WORDS})[ _-]?\\d+(?:[ _-]?[A-Z])?\\s*\\]`, 'gi'), (m, i) => add(i, i + m[0].length, 'custom', 30, 'looks like a placeholder'));

  // ── contact
  each(/(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,4}\.[A-Za-z]{2,24}/g, (m, i) => add(i, i + m[0].length, 'email', 9));
  each(new RegExp(`(?<![A-Za-z0-9._-])[A-Za-z0-9._-]{2,64}@(?:${UPI_HANDLES})\\b(?!\\.[A-Za-z])`, 'gi'), (m, i) => add(i, i + m[0].length, 'upi', 9, 'known UPI handle'));
  each(/(?<![\w\/-]|\d\.)(?:\+\d{1,3}[\s.-]?)?\(?\d{2,5}\)?(?:[\s.-]?\d{2,5}){0,4}(?![\w\/]|[.-]\d)/g, (m, i) => {
    const d = digitsOf(m[0]);
    const plus = m[0].startsWith('+');
    const mobile = /^(?:91|0)?[6-9]\d{9}$/.test(d);
    const landline = /^0[1-8]\d{9}$/.test(d) && /[\s.()-]/.test(m[0]);
    const abroad = plus && d.length >= 10 && d.length <= 13;
    if (!(mobile || landline || abroad)) return;
    if (!plus && d.length === 10 && /^\d{4}[\s-]\d{4}[\s-]\d{2}$/.test(m[0])) return;
    add(i, i + m[0].length, 'phone', mobile ? 6 : 5, mobile ? 'mobile number layout' : landline ? 'landline layout' : 'starts with a country code');
  });

  each(/(?<!\d|\d )[6-9](?: \d){9}(?![ ]?\d)/g, (m, i) => add(i, i + m[0].length, 'phone', 6, 'ten digits written with spaces'));
  each(/(?<![\w.])[6-9]\d[\dXx*]{6}\d{2}(?![\w*])/g, (m, i) => { if (/[Xx*]{3}/.test(m[0])) add(i, i + m[0].length, 'phone', 6, 'partly masked mobile number'); });

  // ── Aadhaar: the word "Aadhaar" in front wins; otherwise the check digit decides
  each(/(?:aadhaar|aadhar|adhaar|adhar|uidai|uid|आधार)(?:\s*(?:card|no|number|num|संख्या|नंबर))?\.?\s*[:#\-–]?\s*((?:\d[\s-]{0,2}){11}\d)(?!\d)/gi, (m) => add(at(m, 1), at(m, 1) + m[1].length, 'aadhaar', 12, verhoeff(digitsOf(m[1])) ? 'follows the word "Aadhaar", check digit is correct' : 'follows the word "Aadhaar" (check digit does not match: possibly a typing mistake)'));
  each(/(?<![\dXx*])(?:[Xx*]{4}[\s-]?){2}\d{4}(?!\d)/g, (m, i) => add(i, i + m[0].length, 'aadhaar', 13, 'masked Aadhaar: the last four digits still show'));
  each(/(?:\bvid|virtual\s+id)\s*[:#\-–]?\s*((?:\d[\s-]?){15}\d)(?!\d)/gi, (m) => add(at(m, 1), at(m, 1) + m[1].length, 'aadhaar', 12, 'Aadhaar virtual ID'));
  each(/(?<![\d-]|\d[ ])[2-9]\d{3}([\s-]?)\d{4}\1\d{4}(?![\d-]|[ ]\d)/g, (m, i) => {
    if (!verhoeff(digitsOf(m[0]))) return;
    const refLike = /(?:ref|txn|utr|rrn|order|transaction|reference|receipt|invoice|bill|booking|ticket)\W*(?:no|id|number)?\W*$/i.test(before(i));
    // Written 4-4-4 and passing the check is an Aadhaar. A bare 12-digit run also passes
    // by chance one time in ten, so it is hidden as a plain long number.
    if (m[1] && !refLike) add(i, i + m[0].length, 'aadhaar', 10, 'written like an Aadhaar and the check digit is correct');
    else add(i, i + m[0].length, 'idnum', 3, 'twelve digits');
  });

  // ── other IDs
  each(/\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/g, (m, i) => add(i, i + 10, 'pan', 9, 'PAN layout'));
  each(/\bpan(?:\s*(?:card|no|number|num))?\.?\s*[:#\-–]?\s*([A-Za-z]{5}\s?\d{4}\s?[A-Za-z])(?![A-Za-z0-9])(?:\s*\/\s*([A-Za-z]{5}\s?\d{4}\s?[A-Za-z])(?![A-Za-z0-9]))?/gi, (m) => {
    add(m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length, 'pan', 10, 'follows the word "PAN"');
    if (m[2]) add(at(m, 2), at(m, 2) + m[2].length, 'pan', 10, 'follows the word "PAN"');
  });
  each(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, (m, i) => { if (gstinValid(m[0])) add(i, i + 15, 'gstin', 11, 'check character is correct'); });
  each(/\b[A-Z]{3}\d{7}\b/g, (m, i) => add(i, i + 10, 'voter', 7, 'voter ID layout'));
  each(new RegExp(`(?<![A-Za-z0-9])(?:${RTO})[ -]?\\d{1,2}[A-Z]?[ -]?[A-Z]{1,3}[ -]?\\d{4}(?![A-Za-z0-9])`, 'gi'), (m, i) => {
    if (/\d[ -]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[ -]?\d{4}$/i.test(m[0])) return;
    if (m[0] === m[0].toLowerCase() && !/[ -]/.test(m[0])) return;
    add(i, i + m[0].length, 'vehicle', 7, 'vehicle number layout');
  });
  each(/(?<![A-Za-z0-9])\d{2}[ -]?BH[ -]?\d{4}[ -]?[A-Z]{1,2}(?![A-Za-z0-9])/g, (m, i) => add(i, i + m[0].length, 'vehicle', 7, 'BH-series vehicle number'));
  each(new RegExp(`(?<![A-Za-z0-9])(?:${RTO})[- ]?\\d{2}[- ]?(?:19|20)\\d{9}(?!\\d)`, 'g'), (m, i) => add(i, i + m[0].length, 'idnum', 9, 'driving licence layout'));
  each(/(?<![A-Za-z0-9])[A-Z][1-9]\d{6}(?![A-Za-z0-9])/g, (m, i) => add(i, i + m[0].length, 'idnum', 6, 'passport number layout'));
  const idValue = (m, g) => { const v = m[g].replace(/[\/\-.]+$/, ''); if (digitsOf(v).length >= 3 && v.length >= 4) add(at(m, g), at(m, g) + v.length, 'idnum', 8, 'follows an ID label'); };
  each(/(?<![A-Za-z])(?:uhid|mrn|mr\s?no|passport|uan|pf|esic?|policy|barcode|roll|enrol?lment|folio|crn|cif|ration\s+card|driving\s+licen[cs]e|licen[cs]e|dl|emp(?:loyee)?\s*(?:id|code|no)|staff\s*(?:id|no)|patient\s*(?:id|no)|customer\s*(?:id|no)|cust\s*id|member(?:ship)?\s*(?:id|no)|ip\s*no|op\s*no|ipd\s*no|opd\s*no|reg(?:istration|n)?\.?\s*no|claim\s*(?:id|no)|loan\s*(?:a\/c|account|no)|consumer\s*(?:id|no)|application\s*(?:id|no)|file\s*no|case\s*no|fir\s*no)\.?(?:\s*(?:no|number|num|id|code)\b\.?)?[ \t]*[:#\-–]?[ \t]*([A-Za-z0-9][A-Za-z0-9\/\-]{2,28}[A-Za-z0-9](?:[ ]\d{3,6}){0,4})/gi, (m) => idValue(m, 1));

  // ── money
  each(/(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g, (m, i) => { if (luhn(digitsOf(m[0]))) add(i, i + m[0].length, 'card', 8, 'check digit is correct'); });
  each(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, (m, i) => add(i, i + 11, 'ifsc', 8, 'IFSC layout'));
  each(/\bifsc(?:\s*code)?\.?\s*[:#\-–]?\s*([A-Za-z]{4}0[A-Za-z0-9]{6})(?![A-Za-z0-9])/gi, (m) => add(at(m, 1), at(m, 1) + 11, 'ifsc', 9, 'follows the word "IFSC"'));
  each(/(?<![A-Za-z])(?:a\/c|acct?|account)\.?(?:\s*(?:no|number|num)\b\.?)?\s*[:#\-–]?\s*([Xx*\d][Xx*\d -]{2,22}\d)(?!\d)/gi, (m) => { if (digitsOf(m[1]).length >= 4) add(at(m, 1), at(m, 1) + m[1].length, 'account', 9, 'follows the word "account"'); });

  each(/(?<![\d-]|\d[ ])\d{4}([ -])\d{4}\1\d{4}(?:\1\d{4})?(?![\d-]|[ ]\d)/g, (m, i) => {
    const groups = m[0].split(/[ -]/).map(Number);
    if (MONEY_BEFORE.test(norm.slice(Math.max(0, i - 16), i))) return;
    if (groups.every((g) => g >= 1900 && g <= 2100) || groups.every((g) => g % 100 === 0 && g <= 2400)) return;
    add(i, i + m[0].length, 'idnum', 3, 'grouped digits, like a card or an ID');
  });

  // ── anything else that is a long run of digits, unless it is money or a count
  each(/(?<![\d.,])\d{9,}(?![\d.,]\d)/g, (m, i) => {
    if (MONEY_BEFORE.test(before(i, 16)) || /^\s?(?:\/-|rupees|crore|lakh)/i.test(norm.slice(i + m[0].length, i + m[0].length + 8))) return;
    add(i, i + m[0].length, 'idnum', 2, 'nine or more digits');
  });

  // ── place
  const addressTo = (start, firstEnd) => {
    // Take in the next lines too while they still read like the rest of an address.
    let end = firstEnd;
    for (let n = 0; n < 3 && !/[1-9]\d{2}\s?\d{3}(?!\d)/.test(norm.slice(start, end)); n++) {
      const nl = norm.indexOf('\n', end);
      if (nl < 0 || norm.slice(end, nl).trim()) break;
      const stop = norm.indexOf('\n', nl + 1);
      const line = norm.slice(nl + 1, stop < 0 ? norm.length : stop);
      if (!line.trim() || line.length > 70 || /^[ \t]*[\p{L}][\p{L} .\/']{1,26}(?::|\t| {3,})/u.test(line)) break;
      end = nl + 1 + line.trimEnd().length;
    }
    add(start, end, 'address', 12, 'follows the word "address"');
  };
  const ADDR_LABEL = '(?:(?:residential|permanent|present|postal|home|office|correspondence|communication|current|mailing|supply|billing|shipping|delivery|property|service|site)\\s+)?(?:address|addr|residence|पता)';
  each(new RegExp(`(?:^|\\n)[ \\t]*${ADDR_LABEL}[ \\t]*(?:[:\\-–]|\\t| {2,})[ \\t]*([^\\n]{6,200})`, 'gi'), (m) => addressTo(at(m, 1), at(m, 1) + m[1].trimEnd().length));
  each(new RegExp(`(?:^|\\n)[ \\t]*${ADDR_LABEL}[ \\t]*[:\\-–]?[ \\t]*\\n[ \\t]*([^\\n]{6,120})`, 'gi'), (m) => addressTo(at(m, 1), at(m, 1) + m[1].trimEnd().length));
  each(/(?<![A-Za-z])(?:residing\s+at|resident\s+of|r\/o|lives\s+at|living\s+at|staying\s+at|stays\s+at|situated\s+at|located\s+at)\s*[:\-–]?\s*([^\n]{6,160})/gi, (m) => {
    const pin = m[1].match(/[1-9]\d{2}\s?\d{3}(?!\d)/);
    const stop = m[1].search(/[.;](?:\s+[A-Z]|\s*$)|,\s+(?:I|having|who|whose|do\s+hereby|hereby)\b/);
    const len = stop > 0 && (!pin || stop < pin.index) ? stop : pin ? pin.index + pin[0].length : m[1].trimEnd().length;
    add(at(m, 1), at(m, 1) + len, 'address', 12, 'follows "residing at" or similar');
  });
  each(/(?<![A-Za-z])((?:Flat|FLAT|Apt|Apartment|H\.?[ ]?No\.?|H\.?[ ]?NO\.?|House[ ]No\.?|HOUSE[ ]NO\.?|Plot|PLOT|Door[ ]No\.?|Shop|SHOP|Room|Qtr|Quarter|Villa|#)[ ]?(?:No\.?[ ]?|NO\.?[ ]?)?[\w\-\/]*\d[\w\-\/]*,?[ ](?:(?!\.[ ][A-Z])[^\n]){4,140}?[1-9]\d{2}[ ]?\d{3})(?!\d|[ ][a-z])/g, (m) => add(at(m, 1), at(m, 1) + m[1].length, 'address', 11, 'starts like an address and ends in a PIN code'));
  each(/(?:pin\s*code|pincode|pin|postal\s+code|पिन(?:\s*कोड)?)\s*[:\-–]?\s*([1-9]\d{2}\s?\d{3})(?!\d)/gi, (m) => add(at(m, 1), at(m, 1) + m[1].length, 'pin', 7, 'follows the word "PIN"'));
  each(/(?<![\p{L}])[\p{L}]{3,40}\s*[-–,]\s*([1-9]\d{5})(?![\d.,]\d|\d)/gu, (m) => add(at(m, 1), at(m, 1) + 6, 'pin', 5, 'six digits after a place name'));
  each(/(?<![A-Za-z])([A-Z][a-z]{2,})[ \t]+([1-9]\d{2}[ ]?\d{3})(?=\s*(?:[.,;)\n]|$))/g, (m) => { const w = m[1].toLowerCase(); if (PLACES.has(w) || !(NOT_NAME.has(w) || COMMON.has(w))) add(at(m, 2), at(m, 2) + m[2].length, 'pin', 5, 'six digits after a place name'); });
  each(/(?<![\u0900-\u097F])[\u0900-\u097F]{3,40}\s*[-–,]?\s*([1-9]\d{5})(?!\d)/g, (m) => add(at(m, 1), at(m, 1) + 6, 'pin', 5, 'six digits after a place name'));

  // ── dates of birth
  each(new RegExp(`(?:d\\.?\\s?o\\.?\\s?b\\.?|date\\s+of\\s+birth|born(?:\\s+on)?|birth\\s*date|birthday|जन्म\\s*(?:तिथि|तारीख|दिनांक)?|(?<![A-Za-z])b\\.)(?:\\s*\\([^)\\n]{0,28}\\))?(?:[ ]+[a-z][a-z ]{0,28}(?=:))?\\s*[:\\-–]?\\s*(${DATE})(?!\\d)`, 'gi'), (m) => add(at(m, 1), at(m, 1) + m[1].length, 'dob', 9, 'follows "date of birth"'));

  // ── names
  // Every run of capitalised words is weighed: is there a label, a title or a
  // relation in front of it, or is one of its words a common Indian name?
  const names = [];            // confirmed names, as written
  const loose = [];            // capitalised runs with no evidence: shown as "check these"
  const runs = [];
  const T = "[A-Z][A-Za-z'’]*\\.?";
  each(new RegExp(`(?<![A-Za-z'’])${T}(?:(?:[ \\t]|(?<=\\.))${T}){0,7}`, 'g'), (m) => {
    const toks = [...m[0].matchAll(new RegExp(T, 'g'))].map((t) => ({ raw: t[0], start: m.index + t.index, w: bare(t[0]) }));
    let run = [];
    const flush = () => { if (run.length) runs.push(run); run = []; };
    for (const t of toks) {
      if (TAIL.has(t.w)) { run = []; continue; }           // "Shri Ram Hospital": the words before it are not a person
      const initial = t.w.length === 1;
      if (isStop(t.w) && !(initial && t.raw.endsWith('.')) && !(initial && run.length && !COMMON.has(t.w))) { flush(); continue; }
      run.push(t);
      // A full stop after a whole word ends the sentence, and the name with it.
      if (t.raw.endsWith('.') && t.w.length > 2 && t.w !== 'mohd') flush();
    }
    flush();
  });
  const endOf = (t, last) => t.start + t.raw.length - (last && t.raw.endsWith('.') && t.w.length > 2 ? 1 : 0) - (/['’]s$/i.test(t.raw.replace(/\.$/, '')) ? 2 : 0);
  const takeRun = (run, from, to, rank, note, least = 3) => {
    let a = from;
    let b = Math.min(to, from + 4);
    while (b > a && run[b].w.length < 2 && !run[b].raw.endsWith('.')) b--;
    while (a < b && run[a].w.length < 2 && !run[a].raw.endsWith('.') && !isName(run[a + 1].w)) a++;
    const start = run[a].start;
    const end = endOf(run[b], true);
    const value = text.slice(start, end);
    if (value.replace(/[^A-Za-z]/g, '').length < least) return false;
    names.push(value);
    add(start, end, 'person', rank, note);
    return true;
  };
  const pending = [];
  for (const run of runs) {
    const s = run[0].start;
    const e = run[run.length - 1].start + run[run.length - 1].raw.length;
    let pre = norm.slice(Math.max(0, s - 90), s);
    let note = '';
    const titled = RX.title.test(pre);
    if (titled) pre = pre.replace(RX.title, '');
    const many = run.length >= 2;
    const dict = run.findIndex((t) => isName(t.w));
    if (RX.strong.test(pre) || RX.nextLine.test(pre)) note = 'follows a "name" label';
    else if (RX.weak.test(pre) && (dict >= 0 || titled)) note = 'follows a label';
    else if (RX.relation.test(pre)) note = 'follows "son of" or similar';
    else if (RX.intro.test(pre) || (RX.iam.test(pre) && (many || dict >= 0))) note = 'follows "my name is"';
    else if (RX.greeting.test(pre)) note = 'follows a greeting';
    else if (RX.signoff.test(pre) && !norm.slice(e, (norm.indexOf('\n', e) + 1 || norm.length + 1) - 1).trim()) note = 'signs the letter';
    else if (titled) note = 'follows a title such as Mr or Dr';
    else if (RX.role.test(pre) || RX.one.test(pre)) note = 'follows a word such as "witness" or "nurse"';
    else if (RX.honorific.test(norm.slice(e, e + 10)) && /[a-z,][ \t]+$/.test(pre) && !run.some((t) => isStop(t.w))) note = 'followed by "ji", "bhai" or similar';
    if (note) { takeRun(run, 0, run.length - 1, 10, note, 2); continue; }
    if (dict >= 0) {
      // A known first name starts the name. A known surname pulls in the words before it.
      // One listed name makes the whole run a name ("Thoibi Devi Ngangom"), unless what follows
      // is plainly a thing ("Asha workers").
      if (run.some((t) => THING.has(t.w))) { pending.push(run); continue; }
      const after = norm.slice(e, e + 12).match(/^[ \t]+([a-z]+)/);
      if (run.length === 1 && after && /^(?:workers?|sweets|stores?|canteen|scheme|yojana|bank|road|nagar|path|chowk|market|hospital|school|college|trust|group|brand|company|sons|branch|district|village|town|city|committee|award|effect|formula)$/.test(after[1])) { pending.push(run); continue; }
      takeRun(run, 0, run.length - 1, 6, 'a common Indian name');
      continue;
    }
    pending.push(run);
  }
  // Lower-case names: after a label, or two known names side by side.
  each(new RegExp(`(?:^|[\\n.;,|(]|\\s{2,}|\\t)[ \\t]*${STRONG_LABEL}[ \\t]*[:\\-–][ \\t]*([a-z]{2,}(?:[ ][a-z]{2,}){0,3})`, 'gi'), (m) => {
    if (m[1] !== m[1].toLowerCase()) return;
    let ws = m[1].split(' ');
    const known = ws.findIndex((w) => !isName(w));
    if (known !== 0) ws = known < 0 ? ws : ws.slice(0, known);
    else if (/name/i.test(m[0].slice(0, m[0].length - m[1].length)) && !ws.slice(0, 2).some((w) => isStop(w) || w.length < 3)) ws = ws.slice(0, 2);
    else return;
    const value = ws.join(' ');
    names.push(value);
    add(at(m, 1), at(m, 1) + value.length, 'person', 10, 'follows a "name" label');
  });
  each(/(?<![A-Za-z])[a-z]{3,}(?:[ ][a-z]{3,})+(?![A-Za-z])/g, (m) => {
    const ws = m[0].split(' ');
    let pos = m.index;
    for (let k = 0; k < ws.length; k++) {
      if (FIRST.has(ws[k]) && k + 1 < ws.length && isName(ws[k + 1])) {
        const value = `${ws[k]} ${ws[k + 1]}`;
        names.push(value);
        add(pos, pos + value.length, 'person', 5, 'two common Indian names together');
        pos += value.length + 1; k += 1;
      } else pos += ws[k].length + 1;
    }
  });
  // Lower-case name after "mera naam" / "my name is". Ordinary words follow these phrases too
  // ("my name is recorded as", "ka naam galat likha hai"), so the word must be a listed name
  // or the sentence must close straight after it.
  each(/(?<![A-Za-z])(mera naam|mera nam|my name is|ka naam|naam)[ \t]+([a-z]{3,}(?:[ ][a-z]{3,})?)(?=([ \t]+(?:hai|hain|h|hoon|hu)\b|[ \t]*(?:[.,;!?\n]|$))?)/gi, (m) => {
    if (m[2] !== m[2].toLowerCase()) return;
    const NOT = /^(?:hai|hain|kya|not|the|galat|sahi|likha|likho|change|wrong|right|recorded|misspelt|misspelled|given|written|spelt|spelled|missing|same|different|nahi|nahin|bhi|toh|kuch|mat|aur|and|from|is|was|has|on|in|as|tha|thi)$/;
    const ws = m[2].split(' ');
    while (ws.length && NOT.test(ws[ws.length - 1])) ws.pop();
    if (!ws.length || ws.some((w) => NOT.test(w) || isStop(w))) return;
    const listed = ws.some((w) => isName(w));
    const own = /^(?:mera|my)/i.test(m[1]);
    const closes = m[3] !== undefined || ws.length < m[2].split(' ').length;
    if (!(listed || (closes && (own || ws.length === 2)))) return;
    const value = ws.join(' ');
    names.push(value);
    add(at(m, 2), at(m, 2) + value.length, 'person', 9, 'follows "naam" or "name is"');
  });
  // Hindi: a name follows नाम, श्री and the like.
  const HW = '[\\u0900-\\u0963\\u0970-\\u097F]+';
  each(new RegExp(`(?:(?<![\\u0900-\\u097F])(?:नाम|श्रीमती|श्रीमान|श्री|स्व\\.?|सुश्री|कुमारी|सरदार|डॉक्टर|डॉ\\.?|डा\\.?|पुत्र|पुत्री|पत्नी|पिता|माता|पति)(?![\\u0900-\\u097F])[ \\t]*[:\\-–]?[ \\t]*)+(${HW}(?:[ \\t]${HW}){0,2})`, 'g'), (m) => {
    let ws = m[1].split(/[ \t]/);
    const halt = ws.findIndex((w) => /^(?:का|की|के|नाम|है|हैं|और|से|को|ने|में|पर|जी|बैंक|अस्पताल|थे|थी|था|कल|आज)$/.test(w));
    if (halt >= 0) ws = ws.slice(0, halt);
    if (!ws.length) return;
    const value = ws.join(' ');
    const i = norm.indexOf(value, at(m, 1));
    if (i < 0) return;
    names.push(value);
    add(i, i + value.length, 'person', 10, 'follows a Hindi name label');
  });

  // The same people again: whole names in any letter case and inside links, then single words.
  const parts = new Map();
  for (const n of [...new Set(names)].slice(0, 600)) {
    const ws = n.split(/[\s.]+/).filter(Boolean);
    const lower = n === n.toLowerCase();
    for (const w of ws) if (w.replace(/[^\p{L}]/gu, '').length >= 3 && !isStop(w.toLowerCase())) parts.set(w.toLowerCase().replace(/['’]s$/, ''), lower || parts.get(w.toLowerCase()) === true);
    if (ws.length >= 2) {
      each(new RegExp(`(?<![\\p{L}\\p{M}])${ws.map(esc).join('[\\s._\\-]*')}(?![\\p{L}\\p{M}])`, 'giu'), (m, i) => {
        const plain = /^[\p{L}\p{M}'’. \t]+$/u.test(m[0]);
        add(i, i + m[0].length, 'person', plain ? 9 : 7, plain ? 'same name as above' : 'a name above, inside a link or handle', n);
      });
    }
  }
  for (const run of pending) {
    const hit = run.findIndex((t) => parts.has(t.w));
    if (hit >= 0) takeRun(run, 0, run.length - 1, 5, 'has a name found above');
    else loose.push({ start: run[0].start, end: endOf(run[run.length - 1], true), size: run.length });
  }
  for (const [w, anyCase] of parts) {
    if (/[\u0900-\u097F]/.test(w)) each(new RegExp(`(?<![\\p{L}\\p{M}])${esc(w)}(?![\\p{L}\\p{M}])`, 'gu'), (m, i) => add(i, i + m[0].length, 'person', 4, 'part of a name above'));
    else if (anyCase) each(new RegExp(`(?<![A-Za-z])${esc(w)}(?![A-Za-z])`, 'g'), (m, i) => add(i, i + m[0].length, 'person', 4, 'part of a name above'));
  }

  for (const term of opts.extra || []) {
    const t = clean(term);
    if (t.length >= 2) each(new RegExp(`(?<![\\p{L}\\p{N}])${esc(t).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu'), (m, i) => add(i, i + m[0].length, 'custom', 20, 'you chose to hide this'));
  }

  // Keep the strongest claim where two overlap, then the longer one.
  found.sort((a, b) => b.rank - a.rank || (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const used = new Uint8Array(text.length + 1);
  const taken = [];
  for (const s of found) {
    let clear = true;
    for (let i = s.start; i < s.end; i++) if (used[i]) { clear = false; break; }
    if (!clear) continue;
    used.fill(1, s.start, s.end);
    taken.push(s);
  }
  taken.sort((a, b) => a.start - b.start);
  const out = { taken, loose, norm };
  cache.set(cacheKey, out);
  if (cache.size > 6) cache.delete(cache.keys().next().value);
  return out;
}

/** Every personal detail found in `text`, as non-overlapping spans in order. */
export function find(text, opts = {}) {
  return scan(text, opts).taken.map((s) => ({ ...s }));
}

/**
 * What Syahi did NOT hide but cannot rule out: capitalised words that may be a
 * name, and codes that may be an ID. The person decides. Returns [{ value, kind, times }].
 */
export function suspects(text, opts = {}) {
  const { taken, loose, norm } = scan(text, opts);
  const free = (a, b) => !taken.some((x) => a < x.end && x.start < b);
  const beside = (a, b) => taken.some((x) => x.type === 'person' && ((a >= x.end && a - x.end <= 2) || (x.start >= b && x.start - b <= 2)));
  const keep = new Set((opts.keep || []).map((s) => s.toLowerCase()));
  const out = new Map();
  const put = (value, kind, order) => { if (keep.has(value.toLowerCase())) return; const o = out.get(value) || { value, kind, times: 0, order }; o.times += 1; out.set(value, o); };
  for (const r of loose) {
    if (!free(r.start, r.end)) continue;
    const value = text.slice(r.start, r.end);
    if (value.replace(/[^A-Za-z]/g, '').length < 3) continue;
    const lead = norm.slice(Math.max(0, r.start - 3), r.start);
    const mid = /[a-z,(“"':|\/][ \t]*$/.test(lead) && !/\n/.test(lead);
    const shout = value === value.toUpperCase();
    // A single capitalised word that opens a sentence is listed only when it acts like a person.
    const next = norm.slice(r.end, r.end + 10);
    const acts = /^[ \t]*(?:&|and\b|from\b|said\b|says\b|told\b|ne\b|ko\b|ka\b|ki\b|ke\b|se\b|bhai\b|ji\b)/.test(next);
    if (isStop(value.replace(/[^A-Za-z]/g, '').toLowerCase())) continue;
    const labelled = /:[ \t]*$/.test(lead);
    if (labelled && r.size === 1 && /^[ \t]+[a-z]/.test(next)) continue; // "Subject: Wrong debit of ..."
    if (beside(r.start, r.end) || mid || r.size >= 2 || (shout && value.length >= 5) || acts) put(value, 'word', beside(r.start, r.end) || r.size >= 2 ? 0 : 1);
  }
  for (const m of norm.matchAll(/(?<![A-Za-z0-9\/-]|\d\.)[A-Za-z0-9]+(?:[\/-][A-Za-z0-9]+)*(?![A-Za-z0-9]|[\/-][A-Za-z0-9]|\.\d)/g)) {
    const v = m[0];
    const digits = v.replace(/\D/g, '').length;
    const letters = /[A-Za-z]/.test(v);
    if (!free(m.index, m.index + v.length)) continue;
    if (!letters && MONEY_BEFORE.test(norm.slice(Math.max(0, m.index - 16), m.index))) continue;
    if (/^\d+-\d+$/.test(v) || /^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}$/.test(v) || /^\d{4}-\d{2}-\d{2}$/.test(v)) continue;
    if ((letters && digits >= 3 && v.length >= 5 && !/^\d+(?:st|nd|rd|th|mg|ml|kg|gm|cm|mm|km|hrs?|yrs?|am|pm|x)$/i.test(v)) || (!letters && digits >= 7)) put(text.slice(m.index, m.index + v.length), 'code', 2);
  }
  return [...out.values()].sort((x, y) => x.order - y.order);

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
        const mine = clean(s.alias ?? s.value).toLowerCase().split(/[\s.]+/).filter(Boolean);
        // Same person only if one spelling is wholly inside the other ("Kavya" in "Kavya Reddy").
        // A shared surname is a relative, and a lone word that fits two people is nobody for certain.
        const fits = people.filter((p) => mine.every((w) => p.full.includes(w)) || p.full.every((w) => mine.includes(w)));
        let who = fits.length === 1 || (fits.length > 1 && mine.length > 1) ? fits[0] : null;
        if (!who) { who = { n: people.length + 1, full: mine, forms: 0 }; people.push(who); }
        if (mine.length > who.full.length) who.full = mine;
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

/**
 * Put the real values back into text that came from the AI.
 * Returns { text, restored, unknown, spans }. `unknown` lists placeholders the
 * AI wrote that are not in the key (changed beyond recognition, or invented).
 */
export function restore(answer, keys) {
  const table = new Map(keys.map((k) => [k.token.toUpperCase(), k.real]));
  // "Person 1" and "PERSON 1" without brackets are read as [PERSON_1].
  const input = String(answer).replace(/(?<![\[\w])(?:PERSON|Person) (\d+)(?![\d\]])/g, (m, n) => (table.has(`[PERSON_${n}]`) ? `[PERSON_${n}]` : m));
  let restored = 0;
  const unknown = new Set();
  const spans = [];
  let out = '';
  let last = 0;
  for (const m of input.matchAll(TOKEN_RE)) {
    const word = (m[1] || m[4]).toUpperCase().replace(/\\/g, '').replace(/[ -]/g, '_').replace(/^VOTERID$/, 'VOTER_ID');
    const n = m[2] || m[5];
    const form = (m[3] || m[6] || '').toUpperCase();
    const real = table.get(`[${word}_${n}${form ? `_${form}` : ''}]`);
    out += input.slice(last, m.index);
    if (real === undefined) { unknown.add(m[0]); out += m[0]; }
    else { spans.push({ start: out.length, end: out.length + real.length }); out += real + (/['’]s\]$/.test(m[0]) ? '’s' : ''); restored += 1; }
    last = m.index + m[0].length;
  }
  out += input.slice(last);
  // Anything else in square brackets that looks like a placeholder was made up by the AI.
  const made = new RegExp(`\\[\\s*[A-Z][A-Z \\\\_-]{1,24}\\d+(?:[ _-]?[A-Z])?\\s*\\]|\\[\\s*(?:${TOKEN_WORDS}|NAME|PATIENT)\\s*\\]`, 'g');
  for (const m of out.matchAll(made)) if (!spans.some((p) => m.index < p.end && p.start < m.index + m[0].length)) unknown.add(m[0]);
  return { text: out, restored, unknown: [...unknown], spans };
}

/** Details the detector can still find in a safe copy (after the person chose to show some). */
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
// An AI can state a result that was never in your paper, or put the right
// number beside the wrong test. Two narrow checks, both on numbers only:
//   added      a number that is nowhere in the paper (and is not plainly advice)
//   misplaced  a number that is in the paper, but on a different line from the
//              label the answer puts it next to

const numbersIn = (text) => {
  const out = [];
  const blank = String(text).replace(TOKEN_RE, (m) => ' '.repeat(m.length));
  for (const m of blank.matchAll(/(?<![A-Za-z\d_])\d[\d,]*(?:\.\d+)?/g)) {
    const raw = m[0].replace(/,+$/, '');
    out.push({ start: m.index, end: m.index + raw.length, raw, value: String(Number(raw.replace(/,/g, ''))) });
  }
  return out;
};

const AFTER_NEUTRAL = /^(?:\s?%|\s?(?:percent|per\s?cent|hours?|hrs?|days?|weeks?|months?|years?|yrs?|minutes?|mins?|seconds?|times?|glass(?:es)?|cups?|litres?|liters?|steps?|servings?|tablets?|doses?)\b|(?:st|nd|rd|th|s)\b|\)(?:\s|$)|\*{1,2}[.)])/i;
const BEFORE_NEUTRAL = /(?:\b(?:step|type|section|sec|article|clause|rule|point|option|part|page|para|paragraph|chapter|grade|stage|phase|level|covid|top|above|below|than|least|most|up\s+to|under|over|within|every|after|about|around|approximately|roughly|nearly)[\s\-.:]*|[-•*]\s*|\*\*)$/i;
const STATED = /(?:\b(?:is|was|are|were|of|at|shows?|showed|reads?|measured|came\s+(?:back\s+)?(?:at|as)|level|value|result|be|comes?\s+to|came\s+to|used|costing|costs?)|[:=(|])\s*$/i;

/** Numbers in `answer` that do not appear anywhere in `paper` and are not plainly advice or counting. */
export function unsupportedNumbers(answer, paper) {
  const have = new Set(numbersIn(paper).map((n) => n.value));
  const text = String(answer);
  return numbersIn(text).filter((n) => {
    if (have.has(n.value)) return false;
    const pre = text.slice(Math.max(0, n.start - 24), n.start);
    const post = text.slice(n.end, n.end + 12);
    const lineStart = text.lastIndexOf('\n', n.start - 1) + 1;
    if (!text.slice(lineStart, n.start).replace(/[\s*#>-]/g, '') && /^\*{0,2}[.):]/.test(post)) return false; // list marker
    if (AFTER_NEUTRAL.test(post) || BEFORE_NEUTRAL.test(pre)) return false;
    const whole = /^\d+$/.test(n.raw);
    if (whole && Number(n.raw) >= 1900 && Number(n.raw) <= 2100) return false;           // a year
    if (/(?:helpline|toll.?free|call|dial|phone|sms|whatsapp|section|act)\b[^.\n]{0,24}$/i.test(text.slice(Math.max(0, n.start - 40), n.start))) return false;
    // Only a number given as a reading or an amount counts: "ALT is 62", "Rs 31,000".
    return STATED.test(pre) || /(?:rs\.?|inr|₹)\s*$/i.test(pre);
  });
}

const NOT_LABEL = /^(?:on|at|in|the|to|by|my|i|we|of|for|from|and|or|if|is|as|an|a|rs|no|date|dated|ref|page|tel|ph|mob|mobile|phone|fax|pin|sr|s\.?\s?no)$/;

/** Lines of the paper that read "label   number ...": label -> the numbers on that line. */
function labelled(paper) {
  const rows = [];
  for (const line of String(paper).split('\n')) {
    const m = line.match(/^[ \t|]*([A-Za-z][A-Za-z0-9 .()\/%-]{0,34}?)[ \t]*(?:[:|=]|\t| {2,}|[ ])[ \t]*(?=\d)/);
    if (!m) continue;
    const label = clean(m[1]).toLowerCase();
    if (label.replace(/[^a-z]/g, '').length < 2 || label.split(' ').length > 4 || NOT_LABEL.test(label)) continue;
    rows.push({ label, values: new Set(numbersIn(line.slice(m[0].length - 0)).map((n) => n.value)), line: clean(line) });
  }
  const names = new Map();
  for (const r of rows) names.set(r.label, names.has(r.label) ? null : r);
  // A long word that belongs to one label only ("ferritin") also stands for that label.
  const seen = new Map();
  for (const r of rows) for (const w of r.label.split(' ')) if (w.length >= 5) seen.set(w, seen.has(w) && seen.get(w) !== r ? null : r);
  for (const [w, r] of seen) if (r && !names.has(w)) names.set(w, r);
  return new Map([...names].filter(([, r]) => r));
}

/**
 * Numbers that ARE in the paper, but the answer puts them next to a label whose
 * own line does not have them ("HDL is 160" when 160 is on the LDL line).
 * Returns [{ start, end, raw, label, line }].
 */
export function misplacedNumbers(answer, paper) {
  const rows = labelled(paper);
  if (!rows.size) return [];
  const have = new Set(numbersIn(paper).map((n) => n.value));
  const text = String(answer);
  const low = text.toLowerCase();
  const out = [];
  for (const n of numbersIn(text)) {
    if (!have.has(n.value) || n.raw.replace(/\D/g, '').length > 6) continue;
    let from = Math.max(0, n.start - 90);
    // Only the clause the number sits in: another test may be named after a comma or "and".
    const cut = Math.max(...['\n', '. ', '; ', ', ', ' and ', ' but ', ' while ', '('].map((c) => low.lastIndexOf(c, n.start - 1)));
    if (cut >= from) from = cut + 1;
    const windowText = low.slice(from, n.start);
    let best = null;
    for (const [label, row] of rows) {
      const m = [...windowText.matchAll(new RegExp(`(?<![a-z0-9])${esc(label)}(?![a-z0-9])`, 'g'))].pop();
      if (m && (!best || m.index + label.length > best.at)) best = { at: m.index + label.length, row, label };
    }
    if (best && !best.row.values.has(n.value)) out.push({ start: n.start, end: n.end, raw: n.raw, label: best.label, line: best.row.line });
  }
  return out;
}
