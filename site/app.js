import { mask, restore, leaks, tally, suspects, unsupportedNumbers, misplacedNumbers, GROUPS, TYPES } from './lib/syahi.js';
import { lock, unlock } from './lib/vault.js';
import { readFile } from './lib/files.js';
import { SAMPLES } from './lib/samples.js';

const $ = (s, r = document) => r.querySelector(s);
const MOTION = !matchMedia('(prefers-reduced-motion: reduce)').matches;

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid) node.append(kid);
  return node;
}

// The real values live here, in memory, and nowhere else.
const state = {
  text: '',
  sampleId: null,
  off: new Set(),   // groups the person switched off
  extra: [],        // words the person chose to hide
  keep: [],         // values the person chose to show
  result: { safe: '', keys: [], spans: [] },
  fine: new Set(),  // unsure words the person looked at and left readable
  opened: null,     // a key opened from a saved file, used instead of this paper's key
  fresh: true,      // play the ink animation on the next draw
};
const opts = () => ({ off: [...state.off], extra: state.extra, keep: state.keep });

// ───────────────────────────── drawing ───────────────────────────

/** Fill `box` with text, wrapping each span in whatever `wrap` returns. */
function paint(box, text, spans, wrap) {
  const out = [];
  let at = 0;
  spans.forEach((s, k) => {
    if (s.start > at) out.push(text.slice(at, s.start));
    const node = wrap(s, k);
    if (state.fresh) { node.classList.add('is-new'); node.style.setProperty('--k', String(Math.min(k, 40))); }
    out.push(node);
    at = s.end;
  });
  if (at < text.length) out.push(text.slice(at));
  box.replaceChildren(...out);
}

/** Count a figure up or down to its new value. */
function bump(node, value) {
  const from = Number(node.dataset.v ?? node.textContent) || 0;
  node.dataset.v = String(value);
  if (!MOTION || from === value) { node.textContent = String(value); return; }
  const began = performance.now();
  const step = (now) => {
    if (node.dataset.v !== String(value)) return; // a newer value took over
    const p = Math.min(1, (now - began) / 380);
    node.textContent = String(Math.round(from + (value - from) * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  node.classList.remove('is-bump'); void node.offsetWidth; node.classList.add('is-bump');
}

/** A rubber stamp on a sheet. `mark` is [words, 'ok' | 'bad'] or null. */
function stamp(node, mark, replay) {
  if (!mark) { node.hidden = true; node.dataset.kind = ''; return; }
  const changed = node.hidden || node.dataset.kind !== mark[1];
  node.hidden = false;
  node.textContent = mark[0];
  node.dataset.kind = mark[1];
  if (changed || replay) { node.classList.remove('is-hit'); void node.offsetWidth; node.classList.add('is-hit'); }
}

function draw() {
  const { text } = state;
  const result = mask(text, opts());
  state.result = result;

  paint($('#source'), text, result.spans, (s) => el('mark', { 'data-g': TYPES[s.type][0], 'data-t': s.token, title: `${TYPES[s.type][2]}: ${s.note}`, text: s.value }));

  // The safe copy is rebuilt from the same spans so both sheets line up.
  const safeSpans = [];
  let shift = 0;
  for (const s of result.spans) {
    const start = s.start + shift;
    safeSpans.push({ start, end: start + s.token.length, token: s.token, group: TYPES[s.type][0], name: TYPES[s.type][2] });
    shift += s.token.length - (s.end - s.start);
  }
  paint($('#safe'), result.safe, safeSpans, (s) => el('span', { class: 'ink', 'data-g': s.group, 'data-t': s.token, title: `${s.name}, hidden`, text: s.token }));

  // Syahi cannot see what it missed, so it never calls the copy safe. It shows
  // what it hid, what the person chose to show, and what it is unsure about.
  const everything = mask(text, { extra: state.extra });
  const left = leaks(result.safe, { extra: state.extra }).length;
  const unsure = suspects(text, opts()).filter((u) => !state.fine.has(u.value));
  if (state.fresh && text.trim()) { const sheet = $('#source'); sheet.classList.remove('is-scan'); void sheet.offsetWidth; sheet.classList.add('is-scan'); }
  const n = result.keys.length;
  // Where the detector is weakest, or after the list was waved away, the stamp stays amber.
  const letters = text.replace(/[^A-Za-z]/g, '');
  const hindi = /[\u0900-\u097F]{2}/.test(text);
  const lower = letters.length > 80 && text.replace(/[^A-Z]/g, '').length / letters.length < 0.02;
  const waved = [...state.fine].filter((v) => text.includes(v)).length;
  const weak = hindi || lower || waved > 0;
  stamp($('#stamp-safe'), !text.trim() ? null : left ? ['Details showing', 'bad'] : unsure.length ? [`Check ${unsure.length} more`, 'warn'] : weak ? ['Read it yourself', 'warn'] : n ? [`${n} inked`, 'ok'] : ['Nothing found', 'warn'], state.fresh);
  bump($('#n-hidden'), n);
  bump($('#n-check'), unsure.length + left);
  $('#n-check').className = left ? 'bad' : unsure.length ? 'warn' : 'zero';
  $('#tally-live').textContent = text.trim() ? `${n} details inked out. ${unsure.length + left} for you to check.` : '';
  const note = $('#safe-note');
  note.classList.toggle('is-bad', left > 0);
  note.textContent = !text.trim() ? 'Nothing to send yet.'
    : left ? `${left} personal detail${left === 1 ? ' is' : 's are'} still readable, because you chose to show ${left === 1 ? 'it' : 'them'}.`
      : hindi ? 'Hindi names are found only after labels such as नाम or श्री. Read this copy line by line before you send it.'
      : lower ? 'This text is mostly lower case, where names are hard to spot. Read this copy line by line before you send it.'
      : waved ? `You left ${waved} unchecked word${waved === 1 ? '' : 's'} readable. Read this copy before you send it.`
      : n ? `Syahi inked ${n} detail${n === 1 ? '' : 's'}. It cannot see what it missed, so read this copy before you send it.` : 'Syahi found nothing personal here. It can miss things: read this copy yourself before you send it.';
  const sus = $('#sus');
  sus.hidden = !unsure.length;
  $('#sus-list').replaceChildren(...unsure.slice(0, 40).map((u) => el('button', { type: 'button', class: `sus-chip${u.kind === 'code' ? ' is-code' : ''}`, title: 'Black this out', onclick: () => hideWord(u.value) }, u.value, u.times > 1 ? el('small', { text: `×${u.times}` }) : null)));
  if (unsure.length > 40) $('#sus-list').append(el('span', { class: 'sus-more', text: `and ${unsure.length - 40} more. Read the copy.` }));
  $('#sus-fine').onclick = () => { for (const u of unsure) state.fine.add(u.value); draw(); };

  // Group switches, with how many details each holds.
  const all = tally(everything.keys);
  $('#groups').replaceChildren(...Object.entries(GROUPS).filter(([g]) => g !== 'custom' || all.custom).map(([g, name]) => {
    const on = !state.off.has(g);
    return el('label', { class: `group${on ? '' : ' is-off'}`, 'data-g': g },
      el('input', { type: 'checkbox', checked: on, onchange: (e) => { if (e.target.checked) state.off.delete(g); else state.off.add(g); draw(); } }),
      name, el('small', { text: String(all[g] || 0) }));
  }));

  // The key.
  $('#key-count').textContent = String(result.keys.length);
  $('#keys').replaceChildren(...result.keys.map((k) => el('tr', {},
    el('td', {}, el('span', { class: 'ink', 'data-g': k.group, text: k.token })),
    el('td', { text: k.real }),
    el('td', { text: `${TYPES[k.type][2]}: ${k.note}${k.times > 1 ? ` (${k.times} times)` : ''}` }),
    el('td', {}, el('button', { type: 'button', class: 'link', text: 'Show it to the AI', onclick: () => {
      if (k.type === 'custom') state.extra = state.extra.filter((x) => x.toLowerCase() !== k.real.toLowerCase());
      else state.keep.push(k.real);
      draw();
    } })))));

  drawOutbox();
  state.fresh = false;
  drawAnswer();
}

/** The exact message that will be copied, with its placeholders marked. */
function drawOutbox() {
  const text = state.text.trim() ? message(state.result.safe, $('#ask').value) : '';
  const out = [];
  let at = 0;
  for (const m of text.matchAll(/\[[A-Z]+(?:_[A-Z]+)*_\d+(?:_[A-Z])?\]/g)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(el('span', { class: 'ink', text: m[0] }));
    at = m.index + m[0].length;
  }
  out.push(text.slice(at));
  $('#outbox').replaceChildren(...out);
  const n = state.result.keys.length;
  $('#outbox-stat').textContent = text ? `${text.length.toLocaleString('en-IN')} characters · ${n} detail${n === 1 ? '' : 's'} replaced` : 'nothing yet';
}

function drawAnswer() {
  const answer = $('#answer').value;
  const box = $('#back');
  const note = $('#back-note');
  const check = $('#check-note');
  if (!answer.trim()) {
    box.replaceChildren();
    box.dataset.empty = 'The answer appears here, with your real details back in place.';
    note.textContent = state.opened ? `Using a saved key with ${state.opened.length} values.` : 'Your details are put back here, on your device.';
    $('#copy-back').hidden = true;
    check.hidden = true;
    stamp($('#stamp-back'), null);
    return;
  }
  const r = restore(answer, state.opened ?? state.result.keys);
  // Two narrow checks on the numbers. Both need the paper, so they are skipped
  // when only a saved key is open.
  const canCheck = !state.opened && state.text.trim();
  const inName = (n) => r.spans.some((p) => n.start < p.end && n.end > p.start);
  const odd = canCheck ? unsupportedNumbers(r.text, state.text).filter((n) => !inName(n)) : [];
  const swapped = canCheck ? misplacedNumbers(r.text, state.text).filter((n) => !inName(n)) : [];
  const spans = [...r.spans.map((p) => ({ ...p, kind: 'back' })), ...odd.map((n) => ({ start: n.start, end: n.end, kind: 'odd', tip: 'This number is not in your paper' })), ...swapped.map((n) => ({ start: n.start, end: n.end, kind: 'swap', tip: `In your paper this number is not on the "${n.label}" line` }))].sort((x, y) => x.start - y.start);
  const keepFresh = state.fresh;
  state.fresh = true;
  paint(box, r.text, spans, (p) => el('span', { class: p.kind, title: p.tip ?? null, text: r.text.slice(p.start, p.end) }));
  state.fresh = keepFresh;
  $('#copy-back').hidden = false;
  stamp($('#stamp-back'), swapped.length ? ['Mixed up?', 'bad'] : odd.length ? ['New numbers', 'warn'] : r.restored ? ['Details back', 'ok'] : null, true);
  note.textContent = r.unknown.length
    ? `${r.restored} put back. ${r.unknown.length} placeholder${r.unknown.length === 1 ? '' : 's'} not in your key: ${r.unknown.slice(0, 4).join(', ')}. The AI changed or invented ${r.unknown.length === 1 ? 'it' : 'them'}.`
    : r.restored ? `${r.restored} detail${r.restored === 1 ? '' : 's'} put back, on your device.` : 'This answer has no placeholders in it.';
  check.hidden = !canCheck;
  check.classList.toggle('is-bad', swapped.length > 0);
  check.classList.toggle('is-warn', !swapped.length && odd.length > 0);
  const list = [...new Set(odd.map((x) => x.raw))];
  const parts = [];
  if (swapped.length) parts.push(`${swapped.slice(0, 3).map((x) => `The answer puts ${x.raw} beside "${x.label}", but your paper reads: ${x.line}.`).join(' ')} The AI may have mixed up two results.`);
  if (odd.length) parts.push(`${list.length} number${list.length === 1 ? '' : 's'} in this answer ${list.length === 1 ? 'is' : 'are'} not in your paper: ${list.slice(0, 8).join(', ')}. The AI added ${list.length === 1 ? 'it' : 'them'}: it can be advice, or a mistake.`);
  check.textContent = parts.length ? parts.join(' ') : 'No new numbers, and none beside the wrong label that Syahi could spot. This checks numbers only, not whether the advice is right.';
}

// ───────────────────────────── actions ───────────────────────────

function load(text, sample = null) {
  state.text = text;
  state.sampleId = sample?.id ?? null;
  state.keep = [];
  state.extra = [];
  state.fine = new Set();
  state.opened = null;
  state.fresh = true;
  $('#vault-status').textContent = '';
  $('#input').value = text;
  $('#answer').value = '';
  if (sample) { $('#ask').value = sample.ask; $('#file-status').textContent = ''; $('#tray').classList.remove('is-done', 'is-bad'); }
  for (const c of document.querySelectorAll('#samples .chip')) c.setAttribute('aria-pressed', String(c.dataset.id === state.sampleId));
  $('#sample-answer').hidden = !sample;
  $('#sample-wrong').hidden = !sample?.wrong;
  $('#answer-note').textContent = sample ? 'The sample answer was written by us for the demo, not by an AI.' : 'Paste what the AI wrote, placeholders and all.';
  draw();
}

function setEditing(on) {
  $('#input').hidden = !on;
  $('#source').hidden = on;
  $('#done').hidden = !on;
  $('#edit').textContent = on ? 'Clear' : 'Paste your own';
  if (on) $('#input').focus();
}

const message = (safe, ask) => `${ask.trim() || 'Please help me with the text below.'}

Words in square brackets such as [PERSON_1] or [PHONE_1] are placeholders for private details. Keep them exactly as written in your answer.

---
${safe}
---`;

async function copyText(text, status, done) {
  try { await navigator.clipboard.writeText(text); status.textContent = done; }
  catch { status.textContent = 'Copying is blocked in this browser. Use the download button instead.'; }
}

function saveText(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function hideWord(word) {
  const w = word.replace(/\s+/g, ' ').trim();
  if (w.length < 2 || w.length > 80) return false;
  state.keep = state.keep.filter((k) => k.toLowerCase() !== w.toLowerCase());
  if (!state.extra.some((x) => x.toLowerCase() === w.toLowerCase())) state.extra.push(w);
  state.fresh = true;
  draw();
  return true;
}

function init() {
  $('#samples').replaceChildren(...SAMPLES.map((s) => el('button', { type: 'button', class: 'chip', 'data-id': s.id, 'aria-pressed': 'false', text: s.name, onclick: () => { setEditing(false); load(s.text, s); } })));

  $('#edit').addEventListener('click', () => {
    if (!$('#input').hidden || state.sampleId) load('', null);
    setEditing(true);
  });
  $('#done').addEventListener('click', () => setEditing(false));
  let wait = null;
  $('#input').addEventListener('input', (e) => {
    state.text = e.target.value;
    state.sampleId = null;
    clearTimeout(wait);
    wait = setTimeout(() => { state.fresh = true; draw(); }, 180);
  });
  // A document from the device: chosen, or dropped anywhere on the page.
  const tray = $('#tray');
  const openFile = async (file) => {
    const status = $('#file-status');
    tray.classList.remove('is-done', 'is-bad');
    tray.classList.add('is-busy');
    status.textContent = `Reading ${file.name} on this device…`;
    try {
      const got = await readFile(file);
      setEditing(false);
      if (SAMPLES.some((x) => x.ask === $('#ask').value) || !$('#ask').value.trim()) $('#ask').value = 'Explain this document to me in simple words. What should I do next?';
      load(got.text, null);
      tray.classList.add('is-done');
      status.textContent = `${file.name} (${got.note}) was read on this device. Nothing was uploaded.`;
    } catch (err) {
      tray.classList.add('is-bad');
      status.textContent = err.message;
    } finally { tray.classList.remove('is-busy'); }
  };
  $('#file').addEventListener('change', (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) openFile(file); });
  const veil = $('#veil');
  const hasFile = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  let depth = 0;
  addEventListener('dragenter', (e) => { if (!hasFile(e)) return; e.preventDefault(); depth += 1; veil.hidden = false; });
  addEventListener('dragover', (e) => { if (hasFile(e)) e.preventDefault(); });
  addEventListener('dragleave', (e) => { if (!hasFile(e)) return; depth = Math.max(0, depth - 1); if (!depth) veil.hidden = true; });
  addEventListener('drop', (e) => {
    if (!hasFile(e)) return;
    e.preventDefault();
    depth = 0; veil.hidden = true;
    const file = e.dataTransfer.files?.[0];
    const more = e.dataTransfer.files.length - 1;
    if (file) { openFile(file).then(() => { if (more > 0) $('#file-status').textContent += ` Only the first of the ${more + 1} files was read.`; }); tray.scrollIntoView({ block: 'center', behavior: MOTION ? 'smooth' : 'auto' }); }
  });
  $('#ask').addEventListener('input', drawOutbox);

  // The step bar at the bottom shows where you are.
  const rail = $('#rail');
  const links = [...rail.querySelectorAll('a')];
  const steps = links.map((a) => $(a.getAttribute('href')).closest('section'));
  const where = () => {
    const mid = innerHeight * 0.45;
    let now = -1;
    steps.forEach((sec, k) => { if (sec.getBoundingClientRect().top < mid) now = k; });
    const past = steps[steps.length - 1].getBoundingClientRect().bottom < 80;
    rail.classList.toggle('is-on', now >= 0 && !past);
    links.forEach((a, k) => { a.classList.toggle('is-now', k === now); a.classList.toggle('is-done', k < now); });
  };
  addEventListener('scroll', where, { passive: true });
  where();

  $('#extra-add').addEventListener('click', () => { if (hideWord($('#extra').value)) $('#extra').value = ''; });
  $('#extra').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#extra-add').click(); } });

  // Select text on the left sheet, and a button offers to black it out.
  const float = $('#sel-hide');
  const offer = () => {
    const sel = document.getSelection();
    const picked = sel && !sel.isCollapsed && $('#source').contains(sel.anchorNode) && $('#source').contains(sel.focusNode) ? sel.toString() : '';
    if (picked.trim().length < 2 || picked.length > 80 || picked.includes('\n')) { float.hidden = true; return; }
    const box = sel.getRangeAt(0).getBoundingClientRect();
    float.hidden = false;
    float.style.left = `${Math.max(8, box.left + scrollX)}px`;
    float.style.top = `${box.bottom + scrollY + 6}px`;
    float.dataset.word = picked;
  };
  document.addEventListener('selectionchange', () => setTimeout(offer, 0));
  float.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection
  float.addEventListener('click', () => { hideWord(float.dataset.word || ''); float.hidden = true; document.getSelection()?.removeAllRanges(); });

  $('#copy').addEventListener('click', () => copyText(message(state.result.safe, $('#ask').value), $('#copy-status'), 'Copied. Paste it into your AI, then bring its answer to step 3.'));
  $('#save').addEventListener('click', () => saveText(message(state.result.safe, $('#ask').value), 'inked-copy.txt'));

  $('#answer').addEventListener('input', drawAnswer);
  $('#sample-answer').addEventListener('click', () => {
    const sample = SAMPLES.find((s) => s.id === state.sampleId);
    if (!sample) return;
    $('#answer').value = sample.answer(state.result.keys);
    drawAnswer();
  });
  $('#sample-wrong').addEventListener('click', () => {
    const sample = SAMPLES.find((s) => s.id === state.sampleId);
    if (!sample?.wrong) return;
    $('#answer').value = sample.wrong(state.result.keys);
    drawAnswer();
    $('#check-note').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  // The key as a file, locked with a password.
  const vault = $('#vault-status');
  $('#key-save').addEventListener('click', async () => {
    try {
      if (!state.result.keys.length) throw new Error('There is nothing in the key yet.');
      saveText(await lock(state.result.keys, $('#pw').value), 'syahi-key.json');
      vault.textContent = `Saved ${state.result.keys.length} values, locked with your password. Keep the file; the AI never gets it.`;
    } catch (err) { vault.textContent = err.message; }
  });
  $('#key-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('This is not a Syahi key file.');
      state.opened = await unlock(await file.text(), $('#pw').value);
      vault.textContent = `Key opened: ${state.opened.length} values. Paste the AI's answer in step 3.`;
      drawAnswer();
    } catch (err) { vault.textContent = err.message; }
  });

  $('#copy-back').addEventListener('click', () => copyText(restore($('#answer').value, state.opened ?? state.result.keys).text, $('#back-note'), 'Copied, with your real details in it.'));

  // Point at a detail on one sheet and its twin on the other sheet lights up.
  const light = (token) => { for (const n of document.querySelectorAll('.desk [data-t]')) n.classList.toggle('is-lit', n.dataset.t === token); };
  const twin = (e) => {
    const hit = e.target.closest?.('.desk [data-t]');
    light(hit?.dataset.t ?? null);
    if (!hit) return;
    const other = hit.closest('#source') ? $('#safe') : $('#source');
    const match = [...other.querySelectorAll('[data-t]')].find((n) => n.dataset.t === hit.dataset.t);
    if (!match) return;
    const gap = match.getBoundingClientRect().top - other.getBoundingClientRect().top;
    if (gap < 8 || gap > other.clientHeight - 40) other.scrollBy({ top: gap - other.clientHeight / 2, behavior: MOTION ? 'smooth' : 'auto' });
  };
  document.addEventListener('mouseover', twin);

  // The band of details turning into placeholders.
  const pairs = [['name', 'PERSON_1'], ['phone', 'PHONE_1'], ['Aadhaar', 'AADHAAR_1'], ['PAN', 'PAN_1'], ['bank account', 'ACCOUNT_1'], ['UPI ID', 'UPI_1'], ['address', 'ADDRESS_1'], ['email', 'EMAIL_1'], ['date of birth', 'DOB_1']];
  const run = () => pairs.map(([word, token]) => el('span', { class: 'tick' }, el('s', { text: word }), el('i', { text: '→' }), el('b', { text: `[${token}]` })));
  $('#ticker').replaceChildren(...run(), ...run());

  // The headline writes a detail, then inks it out, again and again.
  if (MOTION) {
    document.documentElement.classList.add('motion');
    const rot = $('#rot');
    const words = ['your name', 'your Aadhaar', 'your phone', 'your address', 'your bank account', 'your details'];
    let at = 0;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      for (;;) {
        rot.textContent = words[at % words.length];
        rot.classList.remove('is-out');
        await wait(1300);
        rot.classList.add('is-inked');
        await wait(1250);
        at += 1;
        rot.textContent = words[at % words.length];
        rot.classList.add('is-out'); rot.classList.remove('is-inked');
        await wait(500);
      }
    })();
    const seen = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { e.target.classList.add('is-in'); seen.unobserve(e.target); } }, { threshold: 0.08 });
    for (const n of document.querySelectorAll('.step, .prose')) seen.observe(n);
  }

  // Colour themes. The new colours spread from the button like ink in water.
  const root = document.documentElement;
  const swatches = [...document.querySelectorAll('.sw')];
  for (const b of swatches) b.addEventListener('click', () => {
    const set = () => { root.dataset.theme = b.dataset.theme; for (const o of swatches) o.setAttribute('aria-pressed', String(o === b)); };
    const box = b.getBoundingClientRect();
    root.style.setProperty('--tx', `${box.left + box.width / 2}px`);
    root.style.setProperty('--ty', `${box.top + box.height / 2}px`);
    if (MOTION && document.startViewTransition) { const vt = document.startViewTransition(set); vt.ready.catch(() => {}); vt.finished.catch(() => {}); } else set();
  });

  $('#shout').replaceChildren(...Array.from({ length: 12 }, (_, k) => el('span', { class: k % 3 === 1 ? 'is-line' : k % 3 === 2 ? 'is-pop' : '', text: ['Ink out', 'Ask', 'Ink back'][k % 3] })));

  // The light follows the pointer, and the papers in the headline tilt towards it.
  if (MOTION) {
    let queued = false;
    addEventListener('pointermove', (e) => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        root.style.setProperty('--mx', `${e.clientX}px`);
        root.style.setProperty('--my', `${e.clientY}px`);
        root.style.setProperty('--ry', `${((e.clientX / innerWidth) - 0.5) * 14}deg`);
        root.style.setProperty('--rx', `${(0.5 - (e.clientY / innerHeight)) * 10}deg`);
      });
    }, { passive: true });
  }

  load(SAMPLES[0].text, SAMPLES[0]);
}

init();
