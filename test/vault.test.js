import test from 'node:test';
import assert from 'node:assert/strict';
import { lock, unlock } from '../site/lib/vault.js';
import { mask, restore } from '../site/lib/syahi.js';

test('a locked key opens with the right password and restores an answer later', async () => {
  const { keys } = mask('Name: Imran Shaikh, phone 9820077341');
  const file = await lock(keys, 'monsoon-2026');
  assert.ok(!file.includes('Imran') && !file.includes('9820077341'), 'the file does not show the real values');
  const opened = await unlock(file, 'monsoon-2026');
  assert.equal(restore('Call [PERSON_1] on [PHONE_1].', opened).text, 'Call Imran Shaikh on 9820077341.');
});

test('a wrong password, a changed file and a short password are all refused', async () => {
  const { keys } = mask('Name: Imran Shaikh');
  const file = await lock(keys, 'monsoon-2026');
  await assert.rejects(unlock(file, 'monsoon-2027'), /Wrong password/);
  const bent = JSON.parse(file); bent.data = `${bent.data.slice(0, -6)}AAAAAA`;
  await assert.rejects(unlock(JSON.stringify(bent), 'monsoon-2026'), /Wrong password/);
  await assert.rejects(unlock('hello', 'x'), /not a Syahi key file/);
  await assert.rejects(lock(keys, '123'), /at least 6/);
});

test('locking the same key twice gives different files', async () => {
  const { keys } = mask('Name: Imran Shaikh');
  assert.notEqual(await lock(keys, 'monsoon-2026'), await lock(keys, 'monsoon-2026'));
});
