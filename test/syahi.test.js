import test from 'node:test';
import assert from 'node:assert/strict';
import { find, mask, restore, leaks, tally, suspects, unsupportedNumbers, misplacedNumbers, verhoeff, verhoeffDigit, luhn, gstinValid, gstinCheck } from '../site/lib/syahi.js';
import { SAMPLES } from '../site/lib/samples.js';

const types = (text, opts) => find(text, opts).map((s) => `${s.type}:${s.value}`);

test('Aadhaar check digit: the published example passes, one wrong digit fails', () => {
  assert.ok(verhoeff('234567890124') === (verhoeffDigit('23456789012') === 4));
  const good = `49215306678${verhoeffDigit('49215306678')}`;
  assert.ok(verhoeff(good));
  const bad = good.slice(0, 5) + ((Number(good[5]) + 1) % 10) + good.slice(6);
  assert.ok(!verhoeff(bad));
});

test('a 12-digit number is called Aadhaar only when its check digit is right', () => {
  const good = `49215306678${verhoeffDigit('49215306678')}`;
  const spaced = `${good.slice(0, 4)} ${good.slice(4, 8)} ${good.slice(8)}`;
  assert.deepEqual(types(`My Aadhaar is ${spaced}.`), [`aadhaar:${spaced}`]);
  const wrong = good.slice(0, 11) + ((Number(good[11]) + 1) % 10);
  assert.deepEqual(types(`Order ${wrong} shipped.`), [`idnum:${wrong}`], 'still hidden, as a long number');
});

test('card numbers pass Luhn; GST numbers pass their own check', () => {
  assert.ok(luhn('4539578763621486') && !luhn('4539578763621487'));
  assert.deepEqual(types('Card 4539 5787 6362 1486 exp 09/29'), ['card:4539 5787 6362 1486']);
  const g = `27ACDPN8823H1Z${gstinCheck('27ACDPN8823H1Z')}`;
  assert.ok(gstinValid(g) && !gstinValid(`${g.slice(0, 14)}${g[14] === 'A' ? 'B' : 'A'}`));
  assert.ok(types(`GSTIN ${g}`).includes(`gstin:${g}`));
});

test('phone, email, UPI, PAN, IFSC, account, vehicle and PIN code are found', () => {
  const t = types('Call +91 98200 14477 or mail a.b@example.com. Pay ravi.k@okaxis. PAN BQTPS4471K. IFSC HDFC0001182, a/c no. 918020045517733. Car MH 12 QX 4471. Pune - 411045');
  for (const want of ['phone:+91 98200 14477', 'email:a.b@example.com', 'upi:ravi.k@okaxis', 'pan:BQTPS4471K', 'ifsc:HDFC0001182', 'account:918020045517733', 'vehicle:MH 12 QX 4471', 'pin:411045']) assert.ok(t.includes(want), `${want} in ${t.join(' | ')}`);
});

test('lab values, prices and years are left alone', () => {
  assert.deepEqual(types('Platelet count 265000 /cumm (150000 - 410000). Fee Rs 28,000. Glucose 118 mg/dL in 2026. Deposit Rs 1,40,000.'), []);
});

test('a name is found from its label, title or relation, and then everywhere it recurs', () => {
  const spans = find('Patient Name: Mrs. Ananya Deshmukh   Age: 34\nReferred by: Dr. Rohan Kulkarni\nRemarks: Ananya is tired. S/o Yusuf Shaikh');
  const people = spans.filter((s) => s.type === 'person').map((s) => s.value);
  assert.deepEqual(people, ['Ananya Deshmukh', 'Rohan Kulkarni', 'Ananya', 'Yusuf Shaikh']);
});

test('form words and organisations are not mistaken for names', () => {
  assert.deepEqual(types('Dear Customer,\nName: Riya Sen Age: 30 Sex: Female\nDear Sir, the Branch Manager of Deccan National Bank'), ['person:Riya Sen']);
});

test('the same value always gets the same placeholder; other spellings of a person get a lettered one', () => {
  const { safe, keys } = mask('Name: Kavya Reddy. Kavya called 7720045518 twice. Kavya Reddy gave 7720045518.');
  assert.equal(safe, 'Name: [PERSON_1]. [PERSON_1_B] called [PHONE_1] twice. [PERSON_1] gave [PHONE_1].');
  assert.equal(keys.find((k) => k.token === '[PHONE_1]').times, 2);
});

test('every sample: nothing personal is left, and the original comes back exactly', () => {
  for (const s of SAMPLES) {
    const { safe, keys } = mask(s.text);
    assert.deepEqual(leaks(safe).map((l) => `${l.type}:${l.value}`), [], `${s.id} leaks`);
    assert.equal(restore(safe, keys).text, s.text, `${s.id} round trip`);
    assert.ok(keys.length >= 8, `${s.id}: ${keys.length} details`);
    for (const k of keys) assert.ok(!safe.includes(k.real), `${s.id}: "${k.real}" still visible`);
  }
});

test('every sample answer uses only placeholders that exist, and restores to real values', () => {
  for (const s of SAMPLES) {
    const { keys } = mask(s.text);
    const answer = s.answer(keys);
    assert.ok(/\[[A-Z_]+_\d/.test(answer), `${s.id} answer has placeholders`);
    const back = restore(answer, keys);
    assert.deepEqual(back.unknown, [], `${s.id} unknown placeholders`);
    assert.ok(back.restored >= 3 && !/\[[A-Z_]+_\d+(_[A-Z])?\]/.test(back.text));
  }
});

test('placeholders come back even when the AI changes their spelling; unknown ones are reported', () => {
  const { keys } = mask('Name: Imran Shaikh, phone 9820077341');
  const r = restore('Hello [Person 1], we will call PHONE_1 or [person_1]. Also [PERSON_7].', keys);
  assert.equal(r.text, 'Hello Imran Shaikh, we will call 9820077341 or Imran Shaikh. Also [PERSON_7].');
  assert.equal(r.restored, 3);
  assert.deepEqual(r.unknown, ['[PERSON_7]']);
});

test('you can hide any word yourself, keep one visible, and switch a whole group off', () => {
  const text = 'Name: Riya Sen works at Zenlith Labs. Phone 9820077341.';
  assert.ok(mask(text, { extra: ['Zenlith Labs'] }).safe.includes('[HIDDEN_1]'));
  assert.ok(mask(text, { keep: ['9820077341'] }).safe.includes('9820077341'));
  assert.equal(mask(text, { off: ['names'] }).safe, 'Name: Riya Sen works at Zenlith Labs. Phone [PHONE_1].');
  assert.deepEqual(tally(mask(text).keys), { names: 1, contact: 1 });
});

test('empty and plain text are handled', () => {
  assert.deepEqual(mask('').keys, []);
  assert.equal(mask('The weather is nice today.').safe, 'The weather is nice today.');
  assert.equal(restore('nothing here', []).text, 'nothing here');
});

test('a relative with the same surname is a different person', () => {
  const { safe } = mask('My name is Imran Shaikh, S/o Yusuf Shaikh. Imran will come.');
  assert.equal(safe, 'My name is [PERSON_1], S/o [PERSON_2]. [PERSON_1_B] will come.');
});

test('a result the AI made up is caught: the number is not in the paper', () => {
  const lab = SAMPLES.find((s) => s.id === 'lab');
  const { keys } = mask(lab.text);
  const honest = restore(lab.answer(keys), keys).text;
  assert.deepEqual(unsupportedNumbers(honest, lab.text).map((n) => n.raw), [], 'the honest answer uses only numbers from the report');
  const invented = restore(lab.wrong(keys), keys).text;
  assert.deepEqual(unsupportedNumbers(invented, lab.text).map((n) => n.raw), ['62', '58']);
  assert.deepEqual(misplacedNumbers(invented, lab.text).map((n) => `${n.raw} beside ${n.label}`), ['6.9 beside haemoglobin', '9.8 beside tsh'], 'two real results swapped');
  assert.deepEqual(misplacedNumbers(honest, lab.text), []);
});

test('number check: same value in another format passes, list markers and placeholders are ignored', () => {
  const paper = 'Fee Rs 24,999 on 27/12/2026. Haemoglobin 12.0 g/dL. Phone 9820077341.';
  const answer = '1. You paid 24999 rupees.\n2) Haemoglobin is 12.\n3. Call [PHONE_1] within 7 days, by 27/12/2026. T4 was not tested.';
  assert.deepEqual(unsupportedNumbers(answer, paper).map((n) => n.raw), [], 'a duration such as "7 days" is advice, not a result');
  assert.deepEqual(unsupportedNumbers('Your haemoglobin is 11.2 and the fee was Rs 31,000.', paper).map((n) => n.raw), ['11.2', '31,000']);
});
