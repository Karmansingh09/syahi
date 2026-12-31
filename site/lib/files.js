// Read the text out of a document, on this device. Nothing is uploaded.
// Text files directly, Word files with a small unzip of our own, PDF files
// with Mozilla's pdf.js (bundled in ../vendor, loaded only when needed).

const MAX_BYTES = 15_000_000;
const u16 = (v, at) => v.getUint16(at, true);
const u32 = (v, at) => v.getUint32(at, true);

/** Pull one file out of a zip archive. Returns its bytes, or null. */
export async function unzipEntry(buffer, wanted) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) if (u32(view, i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('This file is damaged or is not a Word document.');
  let at = u32(view, end + 16);
  for (let n = u16(view, end + 10); n > 0 && at + 46 <= bytes.length; n--) {
    if (u32(view, at) !== 0x02014b50) break;
    const method = u16(view, at + 10);
    const packed = u32(view, at + 20);
    const size = u32(view, at + 24);
    const nameLen = u16(view, at + 28);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const local = u32(view, at + 42);
    at += 46 + nameLen + u16(view, at + 30) + u16(view, at + 32);
    if (name !== wanted) continue;
    if (size > 40_000_000) throw new Error('This document is too large to read here.');
    const start = local + 30 + u16(view, local + 26) + u16(view, local + 28);
    const data = bytes.subarray(start, start + packed);
    if (method === 0) return data;
    if (method !== 8) throw new Error('This Word file uses a kind of packing Syahi cannot open.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return null;
}

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITY[e.toLowerCase()] ?? m;
  const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

const textOf = (part) => [...part.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => decode(m[1])).join('');
// Everything after the last paragraph end is not a paragraph, so it is dropped.
const paragraphs = (part) => part.split(/<\/w:p>/).slice(0, -1).map(textOf);

/** The text of a Word document's main part (word/document.xml). A table row becomes one line. */
export function docxText(xml) {
  const body = xml.replace(/<w:(?:tab|ptab)\b[^>]*\/>/g, '<w:t>\t</w:t>').replace(/<w:(?:br|cr)\b[^>]*\/>/g, '<w:t>\n</w:t>');
  const lines = [];
  let at = 0;
  for (const table of body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)) {
    lines.push(...paragraphs(body.slice(at, table.index)));
    for (const row of table[0].split(/<\/w:tr>/).slice(0, -1)) lines.push(row.split(/<\/w:tc>/).slice(0, -1).map((cell) => paragraphs(cell).filter(Boolean).join(' ')).join('\t'));
    at = table.index + table[0].length;
  }
  lines.push(...paragraphs(body.slice(at)));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function pdfText(buffer) {
  // The PDF reader runs inside the page, not in a separate worker, so the page's
  // own security rules (no network requests) apply to it too.
  globalThis.pdfjsWorker ??= await import('../vendor/pdf.worker.min.mjs');
  const pdfjs = await import('../vendor/pdf.min.mjs');
  const doc = await pdfjs.getDocument({ data: buffer, isEvalSupported: false, useSystemFonts: true, disableFontFace: true }).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, 40); n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    // Rebuild lines from the position of each piece of text.
    const rows = new Map();
    for (const item of content.items) {
      if (!item.str) continue;
      const y = Math.round(item.transform[5] / 3);
      const key = [...rows.keys()].find((k) => Math.abs(k - y) <= 1) ?? y;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push({ x: item.transform[4], w: item.width, s: item.str, size: Math.abs(item.transform[0]) || 10 });
    }
    const lines = [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, parts]) => {
      parts.sort((a, b) => a.x - b.x);
      let line = '';
      let edge = null;
      for (const p of parts) {
        if (edge !== null) {
          const gap = p.x - edge;
          if (gap > p.size * 1.5) line += '   ';
          else if (gap > p.size * 0.18 && !line.endsWith(' ') && !p.s.startsWith(' ')) line += ' ';
        }
        line += p.s;
        edge = p.x + p.w;
      }
      return line.trimEnd();
    });
    pages.push(lines.join('\n'));
  }
  const total = doc.numPages;
  await doc.destroy();
  return { text: pages.join('\n\n').trim(), pages: total };
}

/** Read a file the person chose. Returns { text, note }. */
export async function readFile(file) {
  const name = file.name.toLowerCase();
  if (file.size > MAX_BYTES) throw new Error('That file is over 15 MB. Paste the part you need instead.');
  if (/\.(png|jpe?g|webp|heic|gif|bmp|tiff?)$/.test(name) || file.type.startsWith('image/')) throw new Error('That is a picture. Syahi cannot read pictures or scans yet. Paste the text instead.');
  if (name.endsWith('.doc')) throw new Error('Old .doc files are not supported. Save it as .docx or PDF, or paste the text.');
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    let out;
    try { out = await pdfText(await file.arrayBuffer()); } catch (err) {
      throw new Error(/password/i.test(String(err?.name) + String(err?.message)) ? 'This PDF is locked with a password. Remove the password first, or paste the text.' : 'This PDF could not be read. Paste the text instead.');
    }
    if (out.text.replace(/\s/g, '').length < 20) throw new Error('This PDF is a scan (pictures of pages), so there is no text in it to read. Paste the text instead.');
    return { text: out.text, note: `PDF, ${out.pages} page${out.pages === 1 ? '' : 's'}${out.pages > 40 ? ', first 40 read' : ''}` };
  }
  if (name.endsWith('.docx')) {
    const part = await unzipEntry(await file.arrayBuffer(), 'word/document.xml');
    if (!part) throw new Error('This file is damaged or is not a Word document.');
    const text = docxText(new TextDecoder().decode(part));
    if (!text) throw new Error('This Word file has no text in it.');
    return { text, note: 'Word document' };
  }
  if (/\.(txt|md|csv|text|log)$/.test(name) || file.type.startsWith('text/') || !file.type) {
    const text = await file.text();
    if (text.includes('\u0000')) throw new Error('Syahi cannot read this kind of file. Use a PDF, a Word (.docx) file or a text file.');
    return { text, note: 'text file' };
  }
  throw new Error('Syahi cannot read this kind of file. Use a PDF, a Word (.docx) file or a text file.');
}
