// Hard cases from an outside review. Every person and number here is invented.
// Each row: a text, what must NOT be readable in the safe copy, what must stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mask, restore, suspects, unsupportedNumbers, misplacedNumbers } from '../site/lib/syahi.js';

const CASES = [
  ['Pt: Meenakshi Iyer 45Y/F c/o knee pain x 3 months. Meenakshi to review.', ['Meenakshi', 'Iyer'], ['knee pain', '3 months']],
  ['UHID 22871 MRN: MR-2026-004417 IP No. IP/26/3391', ['22871', '004417', '3391'], []],
  ['NEFT from TANVI GOKHALE to A/c XX4471. a/c 12345678. Acc. No.: 9988-7766-5544', ['TANVI', 'GOKHALE', '4471', '12345678', '9988'], ['NEFT']],
  ['Sandeep bhaiya: kal Priya aur Jaspreet aa rahe hain', ['Sandeep', 'Priya', 'Jaspreet'], ['kal', 'aa rahe hain']],
  ['This agreement is between Harish Chandra Mehta, aged 58, residing at 14-B, Shanti Kunj Apartments, Model Town, Jalandhar 144003 and the tenant.', ['Harish', 'Mehta', 'Shanti Kunj', 'Jalandhar', '144003'], ['aged 58', 'the tenant']],
  ['Nikhil Varghese, son of Thomas Varghese, will sign.', ['Nikhil', 'Thomas', 'Varghese'], ['will sign']],
  ['I Gurmeet Kaur Sandhu w/o Baljit Singh Sandhu r/o H.No. 221, Gali No. 4, Tilak Nagar, New Delhi state that my scooty DL 8S CK 4421 was stolen. Other: mh 12 ab 1234 and 22 BH 1234 AA.', ['Gurmeet', 'Kaur', 'Baljit', 'Sandhu', 'Gali', 'Tilak', '4421', 'ab 1234', 'BH 1234'], []],
  ['Witness Pappu saw one Rakesh alias Rocky near the gate.', ['Pappu', 'Rakesh', 'Rocky'], ['near the gate']],
  ['Emp Name : ARJUN PRATAP RATHORE   Emp ID: TCS/8834521   PF No: MH/BAN/0044712/000/0098123', ['ARJUN', 'RATHORE', '8834521', '0044712'], []],
  ['Life Assured: Sunita Devi Agarwal\nPolicy number 500123/48/2026/1187\nBorn: 07/03/1984', ['Sunita', 'Agarwal', '500123', '07/03/1984'], []],
  ['Born 14 March 1992. Date of Birth: March 14, 1992. Birthday 14th March 92. b. 14.03.92. DOB 14031992', ['1992', 'March', '14.03.92', '14031992'], []],
  ['Passport No. K7741235, Passport Z3345127, DL No: MH12 20110045678, Emp ID EMP00451, MRN 00458812, Roll 21BCE1045', ['K7741235', 'Z3345127', 'MH12', '20110045678', 'EMP00451', '00458812', '21BCE1045'], []],
  ['Mera naam Imran Sheikh hai aur mere papa Yusuf Sheikh hain.', ['Imran', 'Yusuf', 'Sheikh'], ['Mera naam', 'hain']],
  ['Yesterday Kavita Menon met Deepak at the office of Lakshmi Narayan Pillai.', ['Kavita', 'Menon', 'Deepak', 'Lakshmi', 'Pillai'], ['Yesterday', 'at the office of']],
  ['patient name: ritu sharma\nthis is ritu sharma, my husband anil sharma will come', ['ritu', 'anil', 'sharma'], ['my husband', 'will come']],
  ['Dr. K. R. Sharma saw Patient: S. Venkataraman. Attendant Bunty was there.', ['Sharma', 'Venkataraman', 'Bunty'], ['was there']],
  ['नाम: रमेश कुमार वर्मा\nश्री सुरेश वर्मा\nमोबाइल: ९८७६५४३२१०\nपता: 12, गांधी नगर, जयपुर 302015\nरमेश कल आएंगे।', ['रमेश', 'सुरेश', 'वर्मा', '९८७६५४३२१०', 'गांधी', '302015'], ['कल आएंगे']],
  ['Phones: 98765.43210, (98765) 43210, +91 9876 543 210, 987 654 3210, 022-26543210, 0172 2745566, +91 80 4123 4567, +1 415 555 0134', ['43210', '3210', '26543210', '2745566', '4123', '0134'], ['Phones']],
  ['Typo Aadhaar: 4921 5306 6781. Aadhaar no 8341  7702  9150. VID: 9123 4567 8901 2345. Masked XXXX XXXX 6788.', ['6781', '9150', '2345', '6788'], []],
  ['She lives at Flat 302, Sai Krupa CHS, Linking Road, Bandra West, Mumbai 400050. Call her.', ['Flat 302', 'Sai Krupa', 'Linking', '400050'], ['Call her']],
  ['Residence: B-204 Green Valley\nKoramangala 4th Block\nBengaluru 560034\nPhone: 9820011223', ['Green Valley', 'Koramangala', '560034', '9820011223'], ['Phone:']],
  ['Name: Pooja Bhatt\nlinkedin.com/in/pooja-bhatt-91a2 facebook.com/pooja.bhatt.5 @pooja_bhatt_ poojabhatt.in', ['Pooja', 'pooja', 'bhatt'], ['linkedin.com/in/']],
  ['pan no akTpr4471k / AKTPR 4471 K, IFSC: sbin0001234', ['akTpr4471k', 'AKTPR', 'sbin0001234'], []],
  ['1 | Aarav Bansal | 9811122233 | Indore\n2 | Zoya Mirza | 9811122244 | Bhopal', ['Aarav', 'Bansal', 'Zoya', 'Mirza', '98111'], ['Indore']],
  ['I, Mohd. Arif Khan R/o 12, Civil Lines, Aligarh do solemnly affirm. Deponent Arif. Advocate Nandini Rao', ['Arif', 'Khan', 'Civil Lines', 'Nandini'], []],
  ["From: Ritesh Malhotra <ritesh.m@example.com>\nTo: Sneha Kapoor\nRitesh's file is with Vandana.", ['Ritesh', 'Malhotra', 'ritesh.m', 'Sneha', 'Kapoor', 'Vandana'], ['file is with']],
  ['Father: Ramlal Yadav\nMother Name  Kamla Devi\nEmergency contact: Bittu Yadav\nSpouse: Rekha', ['Ramlal', 'Kamla', 'Bittu', 'Yadav', 'Rekha'], []],
  ['Patient Name\nGeeta Rani\nAddress\n45 Rose Garden Colony\nPatiala 147001', ['Geeta', 'Rose Garden', '147001'], []],
  ['Ref. By : Dr. (Mrs.) S. K. Bhalla   Barcode : 77812345', ['Bhalla'], []],
  ['Counselled by nurse Manjit Kaur. Attendant: Goldy (brother). UHID : CCH/26/88412', ['Manjit', 'Goldy', '88412'], ['(brother)']],
  // must NOT be hidden
  ["Patient: Stable. Doctor: Available on Monday. Dr. Reddy's Laboratories Paracetamol 500. Dr. Lal PathLabs, Mrs. Bectors Food, Shri Ram Hospital.", [], ['Stable', 'Available on Monday', "Reddy's Laboratories Paracetamol 500", 'Lal PathLabs', 'Bectors Food', 'Ram Hospital']],
  ['Shri Prakash Joshi has completed internship. Dr Anjali Deshpande MBBS MD.', ['Prakash', 'Joshi', 'Anjali', 'Deshpande'], ['has completed internship', 'MBBS MD']],
  ['Amount Rs 1234567890, Loan 250000000, Population 1400000000. Fee Rs 24,999 on 27/12/2026. Platelet count 265000.', [], ['1234567890', '250000000', '1400000000', '24,999', '27/12/2026', '265000']],
  ['UPI Ref 634512908877 was sent.', ['634512908877'], ['UPI Ref']],
];

for (const [text, hidden, kept] of CASES) {
  test(`hard case: ${text.slice(0, 48).replace(/\n/g, ' ')}`, () => {
    const { safe, keys } = mask(text);
    for (const h of hidden) assert.ok(!safe.includes(h), `"${h}" is still readable in: ${safe}`);
    for (const k of kept) assert.ok(safe.includes(k), `"${k}" should not be hidden: ${safe}`);
    assert.equal(restore(safe, keys).text, text, 'putting back gives the original');
  });
}

test('a transaction reference is not called an Aadhaar; a mistyped Aadhaar after its label is still hidden', () => {
  assert.match(mask('UPI Ref 634512908877').safe, /\[NUMBER_1\]/);
  assert.match(mask('Aadhaar: 4921 5306 6781').safe, /\[AADHAAR_1\]/);
});

test('what Syahi is unsure about is listed, not called safe', () => {
  const list = suspects('The matter was handled by Zubeida at the Xylo Tower desk, ticket QX/77/4410.').map((s) => s.value);
  assert.ok(list.includes('Zubeida'), list.join(', '));
  assert.ok(list.includes('QX/77/4410'), list.join(', '));
  assert.deepEqual(suspects('Haemoglobin 9.8 g/dL. Platelet count 265000. Vitamin B12 162.'), []);
});

test('text that already looks like a placeholder survives the round trip', () => {
  const text = 'note [PERSON_1] in the template. Name: Rohan Batra';
  const { safe, keys } = mask(text);
  assert.ok(!safe.includes('Rohan'));
  assert.equal(restore(safe, keys).text, text);
});

test('placeholders the AI rewrote are put back or reported, never silently dropped', () => {
  const { keys } = mask('Name: Imran Shaikh. Voter ID ABC1234567. Phone 9820077341.');
  const ok = restore("[PERSON\\_1] and **[Person 1]** and Person 1's report, [VOTER ID 1], `[PHONE_1]`", keys);
  assert.equal(ok.text, "Imran Shaikh and **Imran Shaikh** and Imran Shaikh's report, ABC1234567, `9820077341`");
  const bad = restore('[NAME_1] has [HB_1]; see [PERSON] and [PATIENT_2].', keys);
  assert.deepEqual(bad.unknown.sort(), ['[HB_1]', '[NAME_1]', '[PATIENT_2]', '[PERSON]']);
});

test('number check: swapped results are caught; counting, durations and percentages are not alarms', () => {
  const paper = 'Hb 9.8 g/dL (12-15)\nTSH 6.4\nLDL 160\nHDL 38\nFasting 110\nPP 180';
  assert.deepEqual(misplacedNumbers('HDL is 160 and LDL is 38', paper).map((n) => n.raw), ['160', '38']);
  assert.deepEqual(misplacedNumbers('Hb is 9.8, below 12 to 15. TSH is 6.4. LDL is 160 and HDL is 38.', paper), []);
  const calm = 'You have 2 abnormal results. Step 1: rest. Type 2 diabetes. COVID-19. It is 20% above. Retest in 24 hours, 7 days or 3 months.\n1) rest 2) eat\n**1.** Rest';
  assert.deepEqual(unsupportedNumbers(calm, paper).map((n) => n.raw), []);
  assert.deepEqual(unsupportedNumbers('Your LDL is 190.', paper).map((n) => n.raw), ['190']);
});

test('a huge junk paste does not freeze the page', () => {
  const began = Date.now();
  mask(`${'a'.repeat(30000)}@`); mask('A'.repeat(30000)); mask('क'.repeat(30000));
  assert.ok(Date.now() - began < 1500, `${Date.now() - began} ms`);
});

// Cases from a second outside review, on new texts.
const SECOND = [
  ['Card no 5105 1051 0510 5100 and 6521 4400 1122 3344. Ration card no. 0771 2234 5567.', ['5100', '3344', '5567', '2234'], ['Card no']],
  ['Mob.No.9876501234. Call 9 8 2 2 1 1 3 3 4 4 or 98******21.', ['9876501234', '3 3 4 4', '98******21'], ['Call']],
  ['JOINT HOLDER    LAISHRAM ONGBI MEMCHA\nS/W/D of: HONNAPPA\nClaimant (if different): Thoibi Devi Ngangom\nWitness 1: Kersi Batliwala', ['LAISHRAM', 'MEMCHA', 'HONNAPPA', 'Thoibi', 'Ngangom', 'Kersi', 'Batliwala'], ['JOINT HOLDER']],
  ['mera naam tenzin wangchuk hai. Mr. Ao was there with Fr. Dominic Rebello.', ['tenzin', 'wangchuk', 'Ao ', 'Dominic', 'Rebello'], ['was there']],
  ['Asha workers met Bharti Airtel, Bajaj Auto and Tata Steel staff near Gandhi Maidan. To: Accounts Payable', [], ['Asha workers', 'Bharti Airtel', 'Bajaj Auto', 'Tata Steel', 'Gandhi Maidan', 'Accounts Payable']],
  ['Date of birth (in figures): 09/02/2011. जन्म: 09/05/1992', ['09/02/2011', '09/05/1992'], []],
  ['डॉक्टर मेहरोत्रा ने देखा।', ['मेहरोत्रा'], ['डॉक्टर', 'ने देखा']],
];
for (const [text, hidden, kept] of SECOND) {
  test(`second review: ${text.slice(0, 44).replace(/\n/g, ' ')}`, () => {
    const { safe, keys } = mask(text);
    for (const h of hidden) assert.ok(!safe.includes(h), `"${h}" is still readable in: ${safe}`);
    for (const k of kept) assert.ok(safe.includes(k), `"${k}" should not be hidden: ${safe}`);
    assert.equal(restore(safe, keys).text, text);
  });
}

test('second review: an unknown name that opens a sentence is at least listed', () => {
  assert.ok(suspects('Blessy from HR will call you.').some((s) => s.value === 'Blessy'));
});

test('second review: an honest answer that names two tests in one sentence is not called a mix-up', () => {
  const paper = 'Fasting Blood Sugar : 148 mg/dL (70-100)\nPost Prandial Blood Sugar : 212 mg/dL (up to 140)';
  assert.deepEqual(misplacedNumbers('Fasting sugar 148 and post-meal sugar 212 are both high (targets 100 and 140).', paper), []);
  assert.deepEqual(unsupportedNumbers('Helpline 1800 11 2233. Retest in 2027. Your gross pay comes to about 68,300.', paper).map((n) => n.raw), []);
});

test('second review: a long statement is handled quickly', () => {
  let rows = '';
  for (let i = 0; i < 2000; i++) rows += `0${(i % 9) + 1}/11/2026 UPI/${100000 + i}/Rohan Verma/payment ${(i * 37) % 9000}.00 Cr\n`;
  const began = Date.now();
  mask(rows);
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
});

// Cases from a third outside review: ordinary words must stay readable.
const THIRD_KEEP = [
  'That my name is recorded as shown on the card.', 'The name is misspelt on the card.', 'bete ka naam galat likha hai',
  'company ka naam change ho gaya', 'Haan ji, kal aa jaunga', 'Noted sir.', 'Sure madam', 'Maternal uncle will come',
  'The flat tyre cost me 150000 in repairs', 'my room has 2 beds and costs 120000', 'We closed on Gandhi Jayanti and Durga Puja.',
  'Pradhan Mantri Awas Yojana', 'Indira Gandhi International Airport', 'Rs 1200 3400 5600 are the three instalments',
  'Slots 0900 1100 1300 1500',
];
for (const text of THIRD_KEEP) test(`third review keeps: ${text.slice(0, 40)}`, () => assert.equal(mask(text).safe, text));

const THIRD = [
  ['Given Name   Vikheto\nSurname   Zhimomi', ['Vikheto', 'Zhimomi']],
  ['Date of Birth as per school record: 09-06-1996', ['09-06-1996']],
  ['Supply address: 117/H-2/44, Pandu Nagar, Kanpur', ['Pandu Nagar']],
  ['Husband    XXXX XXXX 3318', ['3318']],
  ['mera naam tenzin wangchuk hai', ['tenzin', 'wangchuk']],
  ['Shop 22, Lajpat Market, New Delhi 110024', ['Lajpat']],
];
for (const [text, hidden] of THIRD) test(`third review hides: ${text.slice(0, 40).replace(/\n/g, ' ')}`, () => {
  const { safe, keys } = mask(text);
  for (const h of hidden) assert.ok(!safe.includes(h), `"${h}" is still readable in: ${safe}`);
  assert.equal(restore(safe, keys).text, text);
});
