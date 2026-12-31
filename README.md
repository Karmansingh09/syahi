# Syahi (स्याही, "ink")

**Demo video (1:49):** https://youtu.be/b16IDhlEkKM

**Black out your details before an AI reads your papers. Get them back in the answer. See what the AI got wrong.**
Live: https://karmansingh09.github.io/syahi/

People paste lab reports, bank letters and agreements into AI chatbots, with their name, phone number, Aadhaar and account number inside. Syahi inks those out first, tells you what it was not sure about, and puts the real values back into the AI's answer on your own device. Then it checks the numbers in that answer against your paper.

![Syahi](docs/top.png)

## Try it in one minute

1. Open the [live site](https://karmansingh09.github.io/syahi/). A sample blood report is loaded with 10 details inked out. Or drop your own PDF, Word (.docx) or text file on the page; it is read on your device.
2. Left sheet: your paper, each detail highlighted. Right sheet: the copy for the AI, with `[PERSON_1]`, `[PHONE_1]`, `[AADHAAR_1]` in their place.
3. If Syahi is unsure about a word or a code, it lists it under the sheets. Tap it to black it out.
4. Step 2: press **Copy question + inked copy** and paste it into any AI assistant.
5. Step 3: paste the AI's answer, or press **Sample answer**. On the right you read it with the real names back.
6. Press **Sample with a mistake**: two results the AI invented and two it swapped are marked.

![A PDF read on the device](docs/upload.png)
![Words Syahi was not sure about](docs/unsure.png)
![Invented and mixed-up results are marked](docs/caught.png)

Four colour themes (paper, night ink, blue ink, green ledger):

![Night ink theme](docs/night.png)

## What is inside

| | |
| --- | --- |
| Names | Found by what is around them ("Patient Name:", "Pt:", "S/o", "Shri", "नाम", a greeting, a sign-off, "nurse", "witness") and by a list of about 1,000 common Indian given names and surnames, so a common name with no label is still found. Rarer names depend on a label or end up in the "not sure" list. Most organisations and places ("Shri Ram Hospital", "Tilak Nagar", "Bharti Airtel") are left alone. |
| One person stays one person | The same person always gets the same placeholder. Another spelling becomes `[PERSON_1_B]`, so the original can be rebuilt exactly. A relative who shares a surname gets a different number. |
| Indian IDs | Aadhaar (Verhoeff check digit, or any number after the word "Aadhaar"), masked Aadhaar, VID, PAN, GSTIN (check character), voter ID, vehicle numbers by state code, passport and driving licence layouts, and anything after labels such as UHID, MRN, Emp ID, Policy No, PF No. |
| Contact, money, place | Mobile numbers in many spellings, landlines, numbers with a country code, email, UPI IDs, bank accounts, cards (Luhn), IFSC, addresses with or without the word "address" and across several lines, PIN codes, dates of birth in several formats. Hindi digits are read too. |
| It never stamps a paper "safe" | Syahi cannot see what it missed. It lists capitalised words and codes it did not hide and lets you black them out with one tap. |
| Opens documents | PDF (a bundled copy of Mozilla's pdf.js, run inside the page), Word .docx (a small unzip written for this project) and text files. |
| Putting it back | Placeholders in the answer are replaced with the real values, even when the AI writes `[Person 1]`, `PERSON_1`, `[PERSON\_1]` or "Person 1's". Placeholders the AI changed beyond recognition or invented are reported. |
| Checks the answer's numbers | A number given as a reading or an amount ("ALT is 62", "Rs 31,000") that is nowhere in your paper is marked. A number that is in your paper but beside the wrong label ("HDL is 160" when 160 is on the LDL line) is marked in red. |
| Locked key | Save the key as a file encrypted with your password (AES-256-GCM, PBKDF2-SHA256, 600,000 rounds) and open it another day. |

## How it is built

No server, no account, no storage, no build step. `site/` is plain HTML, CSS and JavaScript modules.

- `site/lib/syahi.js`: `find`, `mask`, `restore`, `suspects`, `unsupportedNumbers`, `misplacedNumbers` and the checksum functions. Plain text in, plain text out.
- `site/lib/names.js`: the name list.
- `site/lib/files.js`: reads PDF, Word and text files. `site/vendor/` holds pdf.js (Apache 2.0), loaded only when a PDF is opened.
- `site/lib/vault.js`: the password lock.
- `site/app.js`: the page. The list of real values lives in this tab's memory only.

The page's content security policy is `default-src 'none'` with no `connect-src` and `worker-src 'none'`, so its scripts cannot make network requests or start workers. The PDF reader runs inside the page, so the same rule covers it. This does not close every imaginable route (a script could still try to navigate the tab), which is one more reason the code is kept short and open.

```sh
git clone https://github.com/Karmansingh09/syahi && cd syahi
npm test        # 94 tests, nothing to install
npm run serve   # http://localhost:4176
```

`test/hard.test.js` holds difficult texts from three outside reviews that were asked to break the detector: Hinglish, chat messages, names in capitals and in lower case, tables, forms with the value on the next line, Hindi. Most failed at first; they pass now.

### Measured, not promised

The second review wrote 42 new documents with 290 personal details in them (discharge summary, payslip, FIR, chat export, CV, Hindi prose and more).

| | Hidden | Only in the "not sure" list | Missed |
| --- | --- | --- | --- |
| As reviewed | 63% | 21% | 16% |
| After fixing what it found | 72% | 22% | 7% |
| Third review: 42 more new documents, 389 details, never seen before | 76% | 16% | 8% |

The second row is on the same documents the fixes were made from, so it flatters. The third row is the honest one: a different reviewer, new documents, measured before any fixing. Hindi text was the worst group there (34% missed).

Over-hiding: the third review found 18 of 409 phrases that should stay readable were hidden, plus ordinary words such as "Haan ji" and "Gandhi Jayanti". Those cases are fixed and kept as tests (12 of 409 remain). The three reviews scored the project 5, 6 and 6.5 out of 10.

## Real and stand-in

- **Real:** reading PDF and Word files, detection, check-digit maths, inking out, putting back, the "not sure" list, both number checks and the password lock. All in the browser, all covered by tests.
- **Stand-in:** the sample papers are about invented people, and the sample answers were written by hand, one of them with mistakes put in on purpose. Syahi does not call an AI; you carry the inked copy to the assistant of your choice.

## What it cannot do

- It will miss some names: a name with no label that is not on the name list, a lower-case name, a name inside a link. Many appear in the "not sure" list, not all. You must read the copy yourself.
- Addresses without an opener such as "Flat", "H.No" or "residing at" are often missed.
- Hindi text is covered only after labels such as नाम and श्री.
- What is left can still point to a person: a rare illness, an employer, an exact date.
- A scanned PDF or a photo has no text in it to read.
- The number check looks at numbers only. The mix-up check works on papers laid out as a table, one result per line; it misses mix-ups in ordinary sentences and when the AI uses a short form. It cannot tell whether advice is right.
- One 12-digit number in ten passes the Aadhaar check digit by chance, so a bare 12-digit run is hidden as a plain "number", not called an Aadhaar.
- Nobody has audited it.

Syahi is not the first of its kind. Microsoft Presidio removes personal data on servers, and browser extensions such as [Rescriber](https://chromewebstore.google.com/detail/oglddlncokahjddccgjnnpdlgdbijcbl) swap details for placeholders inside ChatGPT. What Syahi adds: no install, Indian ID formats and names, an honest "not sure" list, and a check of the answer's numbers.

Why it matters: in a [KFF poll](https://www.kff.org/health-information-and-trust/kff-tracking-poll-on-health-information-and-trust-use-of-ai-for-health-information-and-advice/) (US adults, early 2026), 41% of those who use AI for health said they had put medical information such as test results into a chatbot.

Built for hack-mas 2026. MIT licence. Fonts: Atkinson Hyperlegible, IBM Plex Mono, Noto Sans Devanagari (SIL Open Font License).
