#!/usr/bin/env node
// Encrypts a finished HTML page so it can sit in this public repo and on the public site.
// Only the ciphertext is committed: the readable page and the passphrase never are.
//
//   PAGE_PASSPHRASE='…' node scripts/encrypt-page.mjs <plain.html> <out/index.html> ["Title on the lock screen"]
//
// AES-256-GCM, key from PBKDF2-SHA256 (600,000 rounds, random salt). The lock screen decrypts in the
// reader's browser with WebCrypto. The file is public, so the passphrase must be long and random.
import { webcrypto as crypto } from 'node:crypto';
import fs from 'node:fs';

const [, , src, out, title = 'Private page'] = process.argv;
const pass = process.env.PAGE_PASSPHRASE;
if (!src || !out || !pass) { console.error('usage: PAGE_PASSPHRASE=… node scripts/encrypt-page.mjs <plain.html> <out.html> [title]'); process.exit(1); }
if (pass.length < 16) { console.error('Passphrase too short: the encrypted file is public, use at least 16 random characters.'); process.exit(1); }

const ITER = 600000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const enc = new TextEncoder();
const base = await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, fs.readFileSync(src)));
const b64 = (u) => Buffer.from(u).toString('base64');
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:wght@300;400&amp;family=Inter:wght@400;500&amp;display=swap">
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#EFE9DC;color:#1D2430;font-family:Inter,system-ui,sans-serif}
main{width:min(26rem,calc(100% - 2rem));padding:2rem 0}
.e{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:#5B6170;margin:0 0 .75rem}
h1{font-family:Fraunces,Georgia,serif;font-weight:300;font-size:2rem;line-height:1.1;margin:0 0 1rem}
p{margin:0 0 1rem;color:#5B6170}
label{display:block;font-size:.85rem;margin-bottom:.35rem}
input{font:inherit;width:100%;box-sizing:border-box;padding:.65rem .75rem;border:1px solid #CFC6B4;border-radius:6px;background:#F6F2E8;color:inherit}
button{font:inherit;margin-top:.75rem;padding:.65rem 1.25rem;border:0;border-radius:6px;background:#2B4C8C;color:#EFE9DC;cursor:pointer}
button[disabled]{opacity:.6;cursor:wait}
input:focus-visible,button:focus-visible{outline:3px solid #2B4C8C;outline-offset:2px}
#msg{min-height:1.5em;margin-top:.75rem;color:#8C4A2E}
</style></head><body>
<main>
  <p class="e">Private</p>
  <h1>${esc(title)}</h1>
  <p>This page is for the people it was sent to. Enter the passphrase you were given.</p>
  <form id="f">
    <label for="p">Passphrase</label>
    <input id="p" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required>
    <button id="b" type="submit">Open</button>
    <p id="msg" role="status"></p>
  </form>
</main>
<script>
const D = {s:'${b64(salt)}', i:'${b64(iv)}', n:${ITER}, c:'${b64(ct)}'};
const u = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
document.getElementById('f').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const msg = document.getElementById('msg'), b = document.getElementById('b');
  if (!(window.crypto && crypto.subtle)) { msg.textContent = 'This browser cannot open the page. Try a current browser over https.'; return; }
  b.disabled = true; msg.textContent = 'Opening…';
  try {
    const pw = document.getElementById('p').value.trim().normalize('NFKC');
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({name: 'PBKDF2', salt: u(D.s), iterations: D.n, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
    const html = new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: u(D.i)}, key, u(D.c)));
    document.open(); document.write(html); document.close();
  } catch (e) { b.disabled = false; msg.textContent = 'That passphrase did not open the page.'; }
});
</script>
</body></html>
`;
fs.mkdirSync(new URL('.', 'file://' + (out.startsWith('/') ? out : process.cwd() + '/' + out)).pathname, { recursive: true });
fs.writeFileSync(out, page);
console.log(`wrote ${out} (${(page.length / 1024).toFixed(0)} KB), ${ITER} PBKDF2 rounds`);
