import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile as fsRead } from 'node:fs/promises';
import { readFile, unzipEntry, docxText } from '../site/lib/files.js';
import { mask } from '../site/lib/syahi.js';

const asFile = (bytes, name, type = '') => new File([bytes], name, { type });

test('a Word file is read on the device and its details are found', async () => {
  const bytes = await fsRead(new URL('./files/letter.docx', import.meta.url));
  const { text, note } = await readFile(asFile(bytes, 'Letter.DOCX'));
  assert.equal(note, 'Word document');
  assert.equal(text, 'To: The Branch Manager\nDear Sir, my name is Farhan Qureshi & my phone is 9820011223.\nPAN\tABCPQ1234K\nLine one\nLine two');
  const { safe } = mask(text);
  assert.ok(!/Farhan|9820011223|ABCPQ1234K/.test(safe), safe);
});

test('a text file is read as it is', async () => {
  const { text } = await readFile(asFile('Name: Zoya Mirza\n', 'note.txt', 'text/plain'));
  assert.equal(text, 'Name: Zoya Mirza\n');
});

test('pictures, old .doc files, unknown files and broken Word files get a plain message', async () => {
  await assert.rejects(readFile(asFile('x', 'scan.jpg', 'image/jpeg')), /picture/);
  await assert.rejects(readFile(asFile('x', 'old.doc')), /\.docx or PDF/);
  await assert.rejects(readFile(asFile(new Uint8Array([0, 1, 2, 0]), 'thing.bin', 'application/octet-stream')), /cannot read this kind/);
  await assert.rejects(readFile(asFile('not a zip at all, just words here', 'fake.docx')), /damaged or is not a Word/);
});

test('unzip returns null for a part that is not there; entities decode', async () => {
  const bytes = await fsRead(new URL('./files/letter.docx', import.meta.url));
  assert.equal(await unzipEntry(bytes, 'word/missing.xml'), null);
  assert.equal(docxText('<w:p><w:r><w:t>A &lt;b&gt; &#65;&#x42;</w:t></w:r></w:p>'), 'A <b> AB');
});
