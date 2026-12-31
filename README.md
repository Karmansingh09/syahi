# Syahi (स्याही, "ink")

**Black out your details before the AI reads your papers. Get them back in the answer.**
Live: https://karmansingh09.github.io/syahi/

People paste lab reports, bank letters and agreements into AI chatbots, with their name, phone number, Aadhaar and account number inside. Syahi inks those out first, shows you exactly what the AI will see, and puts the real values back into the AI's answer on your own device. The AI never sees them.

![Syahi](docs/top.png)

## Try it in one minute

1. Open the [live site](https://karmansingh09.github.io/syahi/). A sample blood report is loaded: **10 details stay with you, 0 reach the AI.** Or drop your own PDF, Word (.docx) or text file on the page; it is read on your device.
2. Left sheet: your paper, with each detail highlighted. Right sheet: the same paper with those places inked out as `[PERSON_1]`, `[PHONE_1]`, `[AADHAAR_1]`.
3. Step 2: press **Copy question + safe copy** and paste it into any AI assistant.
4. Step 3: paste the AI's answer (or press **Use a sample answer**). On the right you read it with the real names back.

Try the other samples, switch a group off, or black out any word yourself.

Four colour themes (paper, night ink, blue ink, green ledger):

![Night ink theme](docs/night.png)

![A PDF read on the device](docs/upload.png)

![Two sheets](docs/desk.png)
![A made-up result is caught](docs/caught.png)

## What is inside

| | |
| --- | --- |
| Check digits, not guesses | A 12-digit number is called an Aadhaar only if its Verhoeff check digit is right. Cards are checked with Luhn, GST numbers with their mod-36 check character. |
| Indian papers | PAN, IFSC, UPI IDs (by known handles), voter ID, vehicle numbers, PIN codes, bank accounts, phone numbers, email, date of birth, addresses. |
| Names | Found from the words around them ("Patient Name:", "S/o", "Shri", "Dear", a sign-off), then hidden everywhere they recur. |
| One person stays one person | The same value always gets the same placeholder. Another spelling of person 1 becomes `[PERSON_1_B]`, so the original text can be rebuilt exactly. A relative with the same surname is a different person. |
| Putting it back | Placeholders in the AI's answer are replaced with the real values, even if the AI wrote `[Person 1]` or `PERSON_1`. Placeholders the AI invented are reported. |
| Opens documents | Drop a PDF, a Word (.docx) file or a text file anywhere on the page. PDFs are read with a bundled copy of Mozilla's pdf.js, Word files with a small unzip written for this project. Nothing is uploaded. |
| Checks the answer | Every number in the AI's answer is looked up in your paper. One that is not there (a test result the AI made up) is underlined in red. Try **Sample with a mistake**. |
| Locked key | Save the key as a file encrypted with your password (AES-256-GCM, PBKDF2) and open it another day to restore an answer. |
| A second look | After inking, Syahi scans the safe copy again from scratch and counts anything personal still readable. |
| Your choices | Switch a group off, show one value to the AI, or black out any word. |

## How it is built

No server, no account, no storage, no build step. `site/` is plain HTML, CSS and JavaScript modules.

- `site/lib/syahi.js`: `find`, `mask`, `restore`, `leaks`, and the three checksum functions. Plain text in, plain text out.
- `site/lib/samples.js`: three invented papers whose ID numbers are generated with correct check digits.
- `site/lib/files.js`: reads PDF, Word and text files on the device. `site/vendor/` holds pdf.js (Apache 2.0), loaded only when a PDF is opened.
- `site/app.js`: the page. The list of real values lives in this tab's memory only.

The page's content security policy forbids every network request except loading its own files (`default-src 'none'`, no `connect-src`; the PDF reader runs under the same rule), so the browser itself blocks the page from sending your text anywhere.

```sh
git clone https://github.com/Karmansingh09/syahi && cd syahi
npm test        # 23 tests, no dependencies to install
npm run serve   # http://localhost:4176
```

## Real and stand-in

- **Real:** detection, check-digit maths, inking out and putting back, all in the browser, covered by tests. Every sample paper round-trips exactly and leaves nothing that the detector can still find.
- **Stand-in:** the sample papers are about invented people, and the sample answers were written by hand, not by an AI. Syahi does not call an AI; you carry the safe copy to the assistant of your choice.

## What it cannot do

- It can miss a name. Names are found from context, so a nickname in the middle of a sentence can slip through. You see the copy first and can black out any word.
- What is left can still point to a person: a rare illness, an employer, an exact date.
- It opens PDF, Word and text files, but a scanned PDF or a photo has no text in it to read.
- The number check is narrow: it says a number is not in your paper, not whether a sentence is true.
- It does not make an AI's advice correct.
- Nobody has audited it.

Syahi is not the first of its kind. Microsoft Presidio removes personal data on servers, and browser extensions such as Rescriber swap details for placeholders inside ChatGPT. Syahi needs no install, knows Indian ID numbers by their check digits, and checks the AI's answer against your paper.

Why it matters: in a KFF poll (US, early 2026), 41% of adults who use AI for health said they had put medical information such as test results into a chatbot.

Built for hack-mas 2026. MIT licence. Fonts: Atkinson Hyperlegible, IBM Plex Mono, Noto Sans Devanagari (SIL Open Font License).
