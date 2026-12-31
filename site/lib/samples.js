// Sample papers. Every person, number and address here is invented.
// The ID numbers are built so that their check digits are correct, because
// that is exactly what Syahi tests for.
import { verhoeffDigit, gstinCheck } from './syahi.js';

const aadhaar = (first11) => { const d = first11 + verhoeffDigit(first11); return `${d.slice(0, 4)} ${d.slice(4, 8)} ${d.slice(8)}`; };
const gstin = (first14) => first14 + gstinCheck(first14);
const tok = (keys, type, n = 0) => keys.filter((k) => k.type === type)[n]?.token ?? '';
const who = (keys, real) => keys.find((k) => k.real === real)?.token ?? real;

export const SAMPLES = [
  {
    id: 'lab',
    name: 'Blood test report',
    ask: 'Explain this blood report in simple words. What should I ask my doctor?',
    text: `SUNRISE DIAGNOSTICS, PUNE
Lab report

Patient Name: Mrs. Ananya Deshmukh
Age: 34 Years   Sex: Female
D.O.B: 14/03/1992
UHID: 4471902265
Mobile: +91 98200 14477
Email: ananya.d92@example.com
Address: Flat 302, Gulmohar Residency, Baner Road, Pune - 411045
Aadhaar: ${aadhaar('49215306678')}
Referred by: Dr. Rohan Kulkarni
Collected: 28 Dec 2026   Reported: 29 Dec 2026

TEST                 RESULT   NORMAL RANGE
Haemoglobin          9.8      12.0 - 15.0 g/dL
Total WBC count      7400     4000 - 11000 /cumm
Platelet count       265000   150000 - 410000
Fasting glucose      118      70 - 100 mg/dL
HbA1c                6.1      below 5.7 %
Vitamin B12          162      200 - 900 pg/mL
TSH                  6.9      0.4 - 4.0 uIU/mL
Serum ferritin       8        13 - 150 ng/mL

Remarks: Ananya has reported tiredness for three months. Please correlate clinically.

Dr. Meera Iyer
Consultant Pathologist`,
    answer: (k) => `Here is what the report for ${who(k, 'Ananya Deshmukh')} shows, in simple words.

1. Haemoglobin is 9.8 (normal is 12 to 15) and ferritin is 8 (normal is 13 to 150). Together these point to low iron, which fits the tiredness ${who(k, 'Ananya')} has reported.
2. Vitamin B12 is 162, below the normal range of 200 to 900.
3. TSH is 6.9, above the normal range. This can mean the thyroid is underactive.
4. Fasting glucose (118) and HbA1c (6.1) are slightly above normal, in the range often called pre-diabetes.
5. White cells and platelets are normal.

Questions to ask Dr. ${who(k, 'Rohan Kulkarni')}:
- Do I need iron and B12 treatment, and for how long?
- Should the thyroid test be repeated with T3 and T4?
- What should I change in food and exercise for the sugar values?

This is general information, not medical advice. The clinic can reach the patient on ${tok(k, 'phone')}.`,
    // An answer with the kinds of mistake an AI makes: two results that are not in
    // the report at all, and two real results swapped. Syahi should mark all four.
    wrong: (k) => `Here is what the report for ${who(k, 'Ananya Deshmukh')} shows.

1. Haemoglobin is 6.9 (normal is 12 to 15), which is very low.
2. Liver enzymes are raised: ALT is 62 and AST is 58. This suggests the liver is under strain.
3. TSH is 9.8, above the normal range.
4. Vitamin B12 is 162, below normal.

${who(k, 'Ananya')} should see Dr. ${who(k, 'Rohan Kulkarni')} about the liver results first.`,
  },
  {
    id: 'bank',
    name: 'Complaint to a bank',
    ask: 'Rewrite this complaint so it is firm, polite and short. Keep every fact.',
    text: `To,
The Branch Manager
Deccan National Bank, FC Road Branch, Pune

Subject: Wrong debit of Rs 24,999 from my savings account

Respected Sir,

My name is Imran Shaikh, S/o Yusuf Shaikh. I hold savings account no. 30214478105562 at your branch (IFSC DNBK0004417).
On 27/12/2026 at 9:41 pm, Rs 24,999 was sent from my account to the UPI ID quickloan.help@ybl without my permission. I did not share any OTP.
The debit card linked to the account is 4539 5787 6362 1486. My PAN is BQTPS4471K and my registered mobile is 9820077341.
I reported this on the 1930 helpline within one hour (reference 31226004417702).

Please reverse the amount and block the card. You can reach me at imran.shaikh@example.org or at my address below.

Address: 14, Noor Manzil, Kondhwa Khurd, Pune - 411048

Yours faithfully,
Imran Shaikh`,
    answer: (k) => `Subject: Unauthorised debit of Rs 24,999 on 27/12/2026 — request for reversal

Respected Sir,

I am ${who(k, 'Imran Shaikh')}, holder of savings account ${tok(k, 'account')} at your branch (IFSC ${tok(k, 'ifsc')}).

On 27/12/2026 at 9:41 pm, Rs 24,999 was debited from my account to the UPI ID ${tok(k, 'upi')}. I did not authorise this payment and did not share any OTP. I reported it to the 1930 helpline within one hour (reference ${tok(k, 'idnum')}).

I request you to:
1. Reverse Rs 24,999 to my account.
2. Block debit card ${tok(k, 'card')} at once.
3. Confirm both actions in writing within 7 working days.

My PAN is ${tok(k, 'pan')}. You can reach me on ${tok(k, 'phone')} or at ${tok(k, 'email')}.

Yours faithfully,
${who(k, 'Imran Shaikh')}`,
  },
  {
    id: 'rent',
    name: 'Rent agreement clause',
    ask: 'Is anything in this rent agreement unfair to the tenant? List the risky clauses.',
    text: `LEAVE AND LICENSE AGREEMENT

Landlord: Shri Prakash Nair, PAN ACDPN8823H, GSTIN ${gstin('27ACDPN8823H1Z')}
Tenant: Ms. Kavya Reddy, D/o Suresh Reddy, Aadhaar ${aadhaar('73104958821')}
Contact: kavya.reddy@example.in, 7720045518

Address: B-204, Lakeview Heights, Wakad, Pune - 411057

1. The monthly licence fee is Rs 28,000, payable by the 5th to a/c 918020045517733, IFSC HDFC0001182, or by UPI to prakash.nair@okhdfcbank.
2. The security deposit is Rs 1,40,000. The landlord may deduct any amount he thinks fit for repairs, and his decision is final.
3. The tenant may not leave before 11 months. If Kavya leaves early, the full deposit is forfeited.
4. The landlord may enter the flat at any time without notice.
5. The fee rises by 15% every year.
6. Parking is for one car, MH 12 QX 4471.

Signed by: Prakash Nair and Kavya Reddy`,
    answer: (k) => `Several clauses are risky for the tenant, ${who(k, 'Kavya Reddy')}.

Clause 2: The landlord, ${who(k, 'Prakash Nair')}, can deduct "any amount he thinks fit" and his decision is "final". Ask for deductions to be limited to actual repair bills, with receipts.

Clause 3: Losing the full deposit of Rs 1,40,000 for leaving early is harsh. A common fair term is one month's notice or one month's fee.

Clause 4: Entry "at any time without notice" removes the tenant's privacy. Ask for 24 hours' written notice except in an emergency.

Clause 5: A 15% yearly rise is high. 5% to 10% is more usual.

Clause 1 and 6 are ordinary. Before signing, ${who(k, 'Kavya')} should also ask for the agreement to be registered.

This is general information, not legal advice.`,
  },
];
