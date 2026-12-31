// Lock the key (the list of real values) with a password, so it can be saved
// as a file and opened later. AES-256-GCM, with the key derived from the
// password by PBKDF2. Uses the browser's own Web Crypto; nothing is uploaded.

const ROUNDS = 600000;
const b64 = (bytes) => { const u = new Uint8Array(bytes); let out = ''; for (let i = 0; i < u.length; i += 8192) out += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(out); };
const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFrom(password, salt, iterations = ROUNDS) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Returns the text of a locked key file. */
export async function lock(keys, password) {
  if (!password || password.length < 8) throw new Error('Use a password of at least 8 characters. A long phrase is best.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(keys.map((k) => ({ token: k.token, real: k.real, type: k.type, group: k.group, note: k.note, times: k.times }))));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt), plain);
  return JSON.stringify({ syahi: 1, kdf: 'PBKDF2-SHA256', rounds: ROUNDS, cipher: 'AES-256-GCM', salt: b64(salt), iv: b64(iv), data: b64(data) });
}

/** Opens a locked key file. Throws if the password is wrong or the file was changed. */
export async function unlock(fileText, password) {
  let file;
  try { file = JSON.parse(fileText); } catch { throw new Error('This is not a Syahi key file.'); }
  if (file?.syahi !== 1 || !file.salt || !file.iv || !file.data) throw new Error('This is not a Syahi key file.');
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(file.iv) }, await keyFrom(password, unb64(file.salt), Math.min(Math.max(Number(file.rounds) || ROUNDS, 100000), 5000000)), unb64(file.data));
    const keys = JSON.parse(new TextDecoder().decode(plain));
    if (!Array.isArray(keys)) throw new Error('bad');
    return keys.filter((k) => typeof k.token === 'string' && typeof k.real === 'string');
  } catch {
    throw new Error('Wrong password, or the file has been changed.');
  }
}
