#!/usr/bin/env node
// Finds and redacts secrets and personal email addresses in the AI-history exports under prompts/.
//
//   node scripts/redact-prompts.mjs            same as "scan"
//   node scripts/redact-prompts.mjs scan       read only; prints COUNTS, exits 1 if anything would be redacted
//   node scripts/redact-prompts.mjs review     read only; prints each finding's surrounding text with the value masked
//   node scripts/redact-prompts.mjs apply      rewrites the files, replacing only the matched values
//
// Options: --root=<repo root> (default: the folder above scripts/)   --dir=<folder to scan> (default: prompts)
//          --redact-jwt=<classes> (default: unverified,unverified-live-context,dev)
//
// It NEVER prints a matched value: only file names, counts, classes and value shapes (length and character kinds).
// Replacements: secrets become [REDACTED], personal email addresses become [REDACTED-EMAIL]. Nothing else in a file
// changes: files are read and written as raw bytes, and `apply` checks the result length (and that every .jsonl line
// still parses) before writing.
//
// What counts as a secret (and what is deliberately left alone):
//   - private key blocks, Neon passwords (npg_...), well-known API key prefixes, non-placeholder Bearer tokens
//   - database URLs with a password, unless it is a placeholder or a local Docker password that is already public
//   - JWT_SECRET / ADMIN_PASSWORD assignments, unless they are placeholders, the public demo admin password, test
//     values, or identifiers in code
//   - JWTs, unless their signature verifies with a test secret from the repo (test tokens are left; unverifiable
//     tokens are redacted)
//   - literal passwords from "password" JSON fields and ADMIN_PASSWORD assignments that appear in no tracked file;
//     every other occurrence of the same string is redacted too
// Personal email addresses: anything @gmail.com or @kluniversity.in (also %40 forms, and the quoted-printable
// forms inside .mhtml, including addresses split by soft line breaks). example.com and other addresses, and file
// paths, are left alone.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const mode = args.find((a) => !a.startsWith('--')) || 'scan';
if (!['scan', 'review', 'apply'].includes(mode)) {
  console.error('usage: node scripts/redact-prompts.mjs [scan|review|apply] [--root=<dir>] [--dir=<folder>] [--redact-jwt=<classes>]');
  process.exit(2);
}
const opt = (name, fallback) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : fallback;
};
const root = path.resolve(opt('root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
const scanDir = opt('dir', 'prompts');
const redactJwt = new Set(opt('redact-jwt', 'unverified,unverified-live-context,dev').split(',').filter(Boolean));
const TOKEN = '[REDACTED]';
const EMAIL_TOKEN = '[REDACTED-EMAIL]';

const readIf = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'latin1') : '');
const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    e.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};
const envValue = (text, key) => {
  const m = text.match(new RegExp('^\\s*' + key + '\\s*=\\s*["\']?([^\\r\\n"\']+)', 'm'));
  return m ? m[1].trim() : null;
};

// ---------- known non-secret / known-local values, held in memory only ----------
const DBURL = /\b(postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/([^\s:\/@"'`\\<>]+):([^\s@"'`\\<>]+)@([^\s\/"'`\\?<>]+)/gd;
const publicPw = new Set(['postgres']);
const testSecrets = new Set();
const devSecrets = new Set();
const publicLiterals = new Set(); // string literals in tracked tests/docs/seed: public by definition

const sourceFiles = [
  ...walk(path.join(root, 'backend', 'tests')),
  ...walk(path.join(root, 'backend', 'src', 'seed')),
  ...walk(path.join(root, 'frontend', 'tests')),
  ...walk(path.join(root, 'frontend', 'src')),
  ...walk(path.join(root, 'docs')).filter((f) => !f.includes('screenshots')),
  ...walk(path.join(root, '.github')),
  path.join(root, 'README.md'),
  path.join(root, 'docker-compose.yml'),
].filter((f) => /\.(ts|tsx|js|mjs|md|yml|yaml|json)$/.test(f));
for (const f of sourceFiles) {
  const t = readIf(f);
  // a JWT_SECRET committed in a tracked file (the CI workflow's test value) is public by definition
  for (const m of t.matchAll(/JWT_SECRET\s*[:=]\s*["']?([^\s"'<>]{8,})/g)) if (!/^[$%{(]/.test(m[1])) testSecrets.add(m[1]);
  for (const m of t.matchAll(/(['"`])((?:(?!\1)[^\\\n]){6,128})\1/g)) {
    publicLiterals.add(m[2]);
    if (!/\s/.test(m[2]) && f.includes(path.join('backend', 'tests'))) testSecrets.add(m[2]);
  }
  for (const m of t.matchAll(DBURL)) publicPw.add(m[3]);
  const pg = envValue(t, 'POSTGRES_PASSWORD');
  if (pg) publicPw.add(pg);
  const pg2 = t.match(/POSTGRES_PASSWORD:\s*["']?([^\s"']+)/);
  if (pg2) publicPw.add(pg2[1]);
}
for (const f of ['.env.test', '.env.test.example', '.env.example']) {
  const t = readIf(path.join(root, 'backend', f));
  const j = envValue(t, 'JWT_SECRET');
  if (j) testSecrets.add(j);
  for (const m of t.matchAll(DBURL)) publicPw.add(m[3]);
}
for (const f of [path.join(root, 'backend', '.env'), path.join(root, '.env')]) {
  const t = readIf(f);
  const j = envValue(t, 'JWT_SECRET');
  if (j) devSecrets.add(j);
  for (const m of t.matchAll(DBURL)) publicPw.add(m[3]); // local docker dev database
}
const PUBLIC_ADMIN = 'Demo@Admin2026';

// ---------- helpers ----------
const PH = /^(?:\$|%|\[|\{|\.{2,}|\*+|x{3,}|X{3,}|your[-_]|change[-_]?me|example|placeholder|redacted|\[REDACTED\]|none$|null$|undefined$|true$|false$|secret$|password$|pass$|pwd$|user$|string$|number$|env\.|process\.|<)/i;
const isPlaceholder = (v) => !v || PH.test(v) || /[()*]|\.\.\./.test(v);
const looksSecret = (v) => v.length >= 16 && /^[A-Za-z0-9+\/=_\-~!@#%^&]+$/.test(v);
const shape = (v) =>
  `len${v.length}` +
  (/[a-z]/.test(v) ? 'a' : '') + (/[A-Z]/.test(v) ? 'A' : '') + (/\d/.test(v) ? '0' : '') + (/[^A-Za-z0-9]/.test(v) ? '#' : '') +
  (/^[A-Za-z][A-Za-z\-_ ]*$/.test(v) ? ' wordlike' : '');
const b64u = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const hmacB64u = (secret, data) =>
  crypto.createHmac('sha256', secret).update(data).digest('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

const jwtMemo = new Map();
const jwtStats = { exp: [], iat: [], roles: new Set(), algs: new Set() };
function jwtKind(tok) {
  if (jwtMemo.has(tok)) return jwtMemo.get(tok);
  let kind;
  const [h, p, s] = tok.split('.');
  let hdr, pl;
  try { hdr = JSON.parse(b64u(h)); pl = JSON.parse(b64u(p)); } catch { jwtMemo.set(tok, 'unparseable'); return 'unparseable'; }
  if (!s || s.length < 20) kind = 'truncated';
  else if (hdr.alg === 'HS256') {
    const data = h + '.' + p;
    kind = 'unverified';
    for (const sec of testSecrets) if (hmacB64u(sec, data) === s) { kind = 'test'; break; }
    if (kind !== 'test') for (const sec of devSecrets) if (hmacB64u(sec, data) === s) { kind = 'dev'; break; }
  } else kind = 'unverified';
  if (kind === 'unverified' || kind === 'dev') {
    if (pl.exp) jwtStats.exp.push(pl.exp);
    if (pl.iat) jwtStats.iat.push(pl.iat);
    if (pl.role) jwtStats.roles.add(String(pl.role));
    jwtStats.algs.add(String(hdr.alg));
  }
  jwtMemo.set(tok, kind);
  return kind;
}

// Quoted-printable: decode while remembering where every decoded character sits in the raw text, so an address
// found in the decoded text (split by soft line breaks, or with =40 / =2E escapes) maps back to its raw span.
function qpIndex(raw) {
  const n = raw.length;
  const chars = new Array(n);
  const start = new Int32Array(n);
  const end = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; ) {
    if (raw.charCodeAt(i) === 61) {
      if (raw.charCodeAt(i + 1) === 13 && raw.charCodeAt(i + 2) === 10) { i += 3; continue; }
      if (raw.charCodeAt(i + 1) === 10) { i += 2; continue; }
      const h = raw.substr(i + 1, 2);
      if (/^[0-9A-Fa-f]{2}$/.test(h)) { chars[m] = String.fromCharCode(parseInt(h, 16)); start[m] = i; end[m] = i + 3; m++; i += 3; continue; }
    }
    chars[m] = raw[i]; start[m] = i; end[m] = i + 1; m++; i++;
  }
  return { dec: chars.slice(0, m).join(''), start, end };
}

// ---------- patterns: each yields {s,e,cls} edits; REDACT decides which classes are replaced ----------
const ENV =
  /\b([A-Z][A-Z0-9_]*(?:TOKEN|SECRET|API_KEY|APIKEY|PASSWORD|PASSWD|PRIVATE_KEY|ACCESS_KEY))\b(?:\\?["'])?\s*[:=]\s*(?:\\?["'])?([^\s"'`\\,;<>)}\]]+)/gd;
const PREFIXED = [
  ['anthropic-key', /\bsk-ant-[A-Za-z0-9_\-]{20,}/gd],
  ['openai-style-key', /\bsk-(?:proj-)?[A-Za-z0-9_\-]{32,}/gd],
  ['google-api-key', /\bAIza[0-9A-Za-z_\-]{35}/gd],
  ['github-token', /\bgh[pousr]_[A-Za-z0-9]{30,}/gd],
  ['github-pat', /\bgithub_pat_[A-Za-z0-9_]{22,}/gd],
  ['slack-token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/gd],
  ['aws-key-id', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/gd],
  ['render-key', /\brnd_[A-Za-z0-9]{20,}/gd],
  ['neon-api-key', /\bnapi_[a-z0-9]{40,}/gd],
  ['vercel-token', /\bvc[pk]_[A-Za-z0-9]{20,}/gd],
  ['gitlab-pat', /\bglpat-[A-Za-z0-9_\-]{20}/gd],
  ['npm-token', /\bnpm_[A-Za-z0-9]{36}/gd],
  ['stripe-key', /\b[sr]k_live_[A-Za-z0-9]{20,}/gd],
];
const patterns = [
  { name: 'private-key-block', re: /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----[A-Za-z0-9+\/=\s\\]{60,}?-----END [A-Z ]{0,20}PRIVATE KEY-----/gd,
    edits: (m) => [{ s: m.indices[0][0], e: m.indices[0][1], cls: 'secret' }] },
  { name: 'neon-password(npg_)', re: /npg_[A-Za-z0-9]{8,}/gd,
    edits: (m) => [{ s: m.indices[0][0], e: m.indices[0][1], cls: /^npg_(?:x+|X+|0+)$/.test(m[0]) ? 'placeholder' : 'secret' }] },
  { name: 'database-url-password', re: DBURL,
    edits: (m) => {
      const pw = m[3], host = m[4];
      let cls;
      if (isPlaceholder(pw) || /^(?:pass|passwd|password|secret|user|username|db|app)$/i.test(pw)) cls = 'placeholder';
      else if (publicPw.has(pw)) cls = 'local-public';
      else if (/neon\.tech/i.test(host)) cls = 'secret-neon';
      else if (/^(?:localhost|127\.0\.0\.1|\[::1\]|db|postgres)(?::\d+)?$/i.test(host)) cls = 'secret-local-unknown';
      else cls = 'secret-other-host';
      return [{ s: m.indices[3][0], e: m.indices[3][1], cls, v: pw }];
    } },
  ...PREFIXED.map(([n, re]) => ({ name: 'api-key:' + n, re,
    edits: (m) => [{ s: m.indices[0][0], e: m.indices[0][1], cls: /x{6,}|\.{3}|\*{3}/i.test(m[0]) ? 'placeholder' : 'secret' }] })),
  { name: 'env-style-assignment', re: ENV,
    edits: (m) => {
      const name = m[1], v = m[2];
      let cls;
      const tag = name === 'JWT_SECRET' ? 'jwt-secret' : name === 'ADMIN_PASSWORD' ? 'admin-password' : 'other:' + name.slice(-24);
      if (isPlaceholder(v)) cls = 'placeholder';
      else if (name === 'ADMIN_PASSWORD' && v === PUBLIC_ADMIN) cls = 'public-demo';
      else if (testSecrets.has(v) || publicPw.has(v) || publicLiterals.has(v)) cls = 'test-or-public';
      else if (name === 'ADMIN_PASSWORD') cls = v.length >= 8 && /\d/.test(v) ? 'secret' : 'code-or-word';
      else if (name !== 'JWT_SECRET') cls = 'other-name-review'; // only JWT_SECRET and ADMIN_PASSWORD are in scope here
      else if (looksSecret(v)) cls = 'secret';
      else cls = 'short-unclassified';
      return [{ s: m.indices[2][0], e: m.indices[2][1], cls, v, tag }];
    } },
  { name: 'bearer-non-jwt', re: /\bBearer\s+([A-Za-z0-9._~+\/=\-]{20,})/gd,
    edits: (m) => [{ s: m.indices[1][0], e: m.indices[1][1], cls: /^eyJ/.test(m[1]) ? 'jwt-handled-below' : isPlaceholder(m[1]) ? 'placeholder' : 'secret-ish' }] },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/gd,
    edits: (m, text) => {
      let kind = jwtKind(m[0]);
      if (kind === 'unverified') {
        const a = m.indices[0][0];
        if (/onrender\.com/i.test(text.slice(Math.max(0, a - 3000), a + 3000))) kind = 'unverified-live-context';
      }
      return [{ s: m.indices[0][0], e: m.indices[0][1], cls: kind }];
    } },
  { name: 'json-password-field', re: /"password\\?"\s*:\s*\\?"([^"\\\s]{1,200})\\?"/gd, info: true,
    edits: (m) => [{ s: m.indices[1][0], e: m.indices[1][1], cls: isPlaceholder(m[1]) ? 'placeholder' : m[1] === PUBLIC_ADMIN ? 'public-demo' : publicLiterals.has(m[1]) ? 'in-tracked-files' : 'not-in-tracked-files', v: m[1] }] },
];
const REDACT = (p, cls) => {
  if (p.info) return false; // password fields are handled by the "same string everywhere" pass below
  if (p.name === 'jwt') return redactJwt.has(cls);
  if (p.name === 'bearer-non-jwt') return cls === 'secret-ish';
  return cls === 'secret' || (cls.startsWith('secret-') && cls !== 'secret-local-unknown'); // local-unknown = a throwaway build:xxxxx@localhost URL
};

// Personal email addresses (also %40 forms). example.com and every other domain are left alone.
const EMAIL = /[A-Za-z0-9._%+-]+(?:@|%40)(?:[A-Za-z0-9-]+\.)*(?:gmail\.com|kluniversity\.in)(?![A-Za-z0-9-])/gi;
function emailEdits(text, rel) {
  const edits = [];
  if (rel.endsWith('.mhtml')) {
    const { dec, start, end } = qpIndex(text);
    for (const m of dec.matchAll(EMAIL)) {
      const s = start[m.index], e = end[m.index + m[0].length - 1];
      edits.push({ s, e, qp: text.slice(s, e) !== m[0] });
    }
    return edits;
  }
  for (const m of text.matchAll(EMAIL)) {
    let s = m.index;
    const e = s + m[0].length;
    // inside a JSON string, "\nname@..." is a newline escape followed by the name: keep the escape intact
    if (rel.endsWith('.jsonl') && text[s - 1] === '\\') {
      if (/^u[0-9a-fA-F]{4}/.test(text.slice(s, s + 5))) s += 5;
      else if (/[nrtbf]/.test(text[s])) s += 1;
    }
    if (e - s < 6) continue;
    edits.push({ s, e, qp: false });
  }
  return edits;
}

// ---------- run ----------
const files = walk(path.join(root, scanDir)).filter((f) => !f.endsWith('.gitkeep')).sort();

// pre-pass: (1) any JWT_SECRET literal in the exports is a candidate signing secret for the JWT check;
// (2) literal account/admin passwords that are NOT in any tracked file are collected so that every occurrence of
// the same string can be redacted wherever it appears (kept in memory, never printed).
const knownPw = new Set();
for (const f of files) {
  const t = fs.readFileSync(f, 'latin1');
  for (const m of t.matchAll(/JWT_SECRET\s*[:=]\s*(?:\\?["'])?([^\s"'`\\,;<>)}\]]{8,})/g)) if (!isPlaceholder(m[1])) devSecrets.add(m[1]);
  for (const m of t.matchAll(/"password\\?"\s*:\s*\\?"([^"\\\s]{1,200})\\?"/g)) {
    const v = m[1];
    if (!isPlaceholder(v) && v !== PUBLIC_ADMIN && !publicLiterals.has(v)) knownPw.add(v);
  }
  for (const m of t.matchAll(ENV)) {
    if (m[1] === 'ADMIN_PASSWORD') {
      const v = m[2];
      if (!isPlaceholder(v) && v !== PUBLIC_ADMIN && v.length >= 8 && /\d/.test(v) && !testSecrets.has(v) && !publicLiterals.has(v)) knownPw.add(v);
    }
  }
}
for (const s of testSecrets) devSecrets.delete(s); // dev = signing secrets seen only in the exports
console.log(`mode=${mode} root=${root} dir=${scanDir}`);
console.log(`known values in memory: testSecrets=${testSecrets.size} publicDbPw=${publicPw.size} publicLiterals=${publicLiterals.size}; exports: candidate dev signing secrets=${devSecrets.size}, literal passwords to redact everywhere=${knownPw.size}`);

const total = {};
const shapes = {};
const tally = (key, n = 1) => (total[key] = (total[key] || 0) + n);
const emailDomains = {};
const reviewLines = {};
const REVIEW = /secret admin-password|secret jwt-secret|short-unclassified jwt-secret|secret-local-unknown|jwt \[|not-in-tracked-files/;
let pathHits = 0;
let pending = 0;
let changedFiles = 0;

for (const f of files) {
  const rel = path.relative(root, f).replace(/\\/g, '/');
  const orig = fs.readFileSync(f, 'latin1');
  let text = orig;
  const fileTally = {};
  let expectedLen = orig.length;
  let replacements = 0;
  const bump = (key, n = 1) => { fileTally[key] = (fileTally[key] || 0) + n; tally(key, n); };
  const replaceSpans = (edits, token) => {
    edits.sort((a, b) => b.s - a.s);
    for (const ed of edits) {
      expectedLen += token.length - (ed.e - ed.s);
      replacements++;
      text = text.slice(0, ed.s) + token + text.slice(ed.e);
    }
  };

  for (const p of patterns) {
    const edits = [];
    for (const m of text.matchAll(p.re)) {
      for (const ed of p.edits(m, text)) {
        const key = `${p.name} [${ed.cls}${ed.tag ? ' ' + ed.tag : ''}]`;
        bump(key);
        if (ed.v !== undefined && (ed.cls.startsWith('secret') || ed.cls === 'short-unclassified' || ed.cls === 'not-in-tracked-files')) {
          const k = `${p.name}/${ed.cls}/${shape(ed.v)}`;
          shapes[k] = (shapes[k] || 0) + 1;
        }
        if (REDACT(p, ed.cls)) { edits.push(ed); pending++; }
        if (mode === 'review' && REVIEW.test(key)) {
          const mask = (x) => x.replace(/[A-Za-z0-9+\/=_\-~!@#%^&.]{14,}/g, '<RUN>').replace(/\s+/g, ' ');
          const win = text.slice(Math.max(0, ed.s - 3000), ed.e + 3000);
          const near = `${/onrender\.com/i.test(win) ? 'LIVE ' : ''}${/localhost|127\.0\.0\.1/i.test(win) ? 'LOCAL' : ''}`;
          const line = `[${key}] [${near.trim() || '-'}] ...${mask(text.slice(Math.max(0, ed.s - 70), ed.s))}<VAL len=${ed.e - ed.s}>${mask(text.slice(ed.e, ed.e + 12))}`;
          reviewLines[line] = (reviewLines[line] || 0) + 1;
        }
      }
    }
    if (mode === 'apply' && edits.length) replaceSpans(edits, TOKEN);
  }

  // every remaining occurrence of a collected literal password, JSON-escaped or not
  for (const pw of knownPw) {
    for (const variant of new Set([pw, JSON.stringify(pw).slice(1, -1)])) {
      const n = text.split(variant).length - 1;
      if (!n) continue;
      bump('known literal password, every occurrence [secret]', n);
      pending += n;
      if (mode === 'apply') {
        text = text.split(variant).join(TOKEN);
        expectedLen += (TOKEN.length - variant.length) * n;
        replacements += n;
      }
    }
  }

  // personal email addresses
  const emails = emailEdits(text, rel);
  if (emails.length) {
    bump('personal email address (gmail.com / kluniversity.in) [redact]', emails.length);
    const qp = emails.filter((e) => e.qp).length;
    if (qp) bump('  of which quoted-printable-encoded or split by a soft line break', qp);
    pending += emails.length;
    if (mode === 'apply') replaceSpans(emails, EMAIL_TOKEN);
  }

  // informational: remaining private-key markers, email domains left in place (counts only), local paths
  const markers = (text.match(/-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----/g) || []).length;
  if (markers) fileTally['private-key-marker-only (no key body) [leave]'] = markers;
  const infoText = rel.endsWith('.mhtml') ? qpIndex(text).dec : text;
  for (const m of infoText.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)) {
    const d = m[1].toLowerCase();
    emailDomains[d] = (emailDomains[d] || 0) + 1;
  }
  pathHits += (text.match(/Users[\\\/]{1,4}[A-Za-z0-9_.-]+/g) || []).length;

  // a secret that only appears quoted-printable-encoded would be missed by the raw scan
  if (rel.endsWith('.mhtml')) {
    const dec = qpIndex(orig).dec;
    let encOnly = 0;
    for (const p of patterns) {
      const raw = [...orig.matchAll(p.re)].flatMap((m) => p.edits(m, orig)).filter((e) => REDACT(p, e.cls)).length;
      const dc = [...dec.matchAll(p.re)].flatMap((m) => p.edits(m, dec)).filter((e) => REDACT(p, e.cls)).length;
      if (dc > raw) encOnly += dc - raw;
    }
    if (encOnly) bump('ENCODED-ONLY secret matches (quoted-printable) [needs manual care]', encOnly);
  }

  if (mode === 'apply' && replacements) {
    if (text.length !== expectedLen) throw new Error(`length mismatch in ${rel}: not written`);
    if (rel.endsWith('.jsonl')) {
      let bad = 0;
      for (const line of text.split('\n')) if (line.trim()) { try { JSON.parse(line); } catch { bad++; } }
      if (bad) throw new Error(`${rel}: ${bad} line(s) would no longer be valid JSON; not written`);
    }
    fs.writeFileSync(f, text, 'latin1');
    changedFiles++;
  }
  console.log(`\n${rel}  (${orig.length} bytes${mode === 'apply' && replacements ? `, ${replacements} replacement(s) written` : ''})`);
  const keys = Object.keys(fileTally).sort();
  if (!keys.length) console.log('  (no matches)');
  for (const k of keys) console.log(`  ${String(fileTally[k]).padStart(6)}  ${k}`);
}

if (mode === 'review') {
  console.log('\n===== REVIEW: masked context (values never shown; RUN = long token hidden) =====');
  for (const [l, n] of Object.entries(reviewLines).sort()) console.log(`${String(n).padStart(4)}x ${l}`);
}
console.log('\n===== TOTALS (pattern [class]) =====');
for (const k of Object.keys(total).sort()) console.log(`${String(total[k]).padStart(7)}  ${k}`);
console.log('\n===== value SHAPES for non-placeholder findings (no values) =====');
for (const k of Object.keys(shapes).sort()) console.log(`${String(shapes[k]).padStart(7)}  ${k}`);
const when = (a) => (a.length ? `${new Date(Math.min(...a) * 1000).toISOString()} .. ${new Date(Math.max(...a) * 1000).toISOString()}` : 'n/a');
console.log(`\nunverified/dev JWT payload dates: iat ${when(jwtStats.iat)}; exp ${when(jwtStats.exp)}; roles=${[...jwtStats.roles].join(',') || 'n/a'}; distinct tokens seen=${jwtMemo.size}`);
console.log('\n===== email domains still present after this run (counts; local parts never shown) =====');
for (const [d, n] of Object.entries(emailDomains).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`${String(n).padStart(7)}  ${d}`);
console.log(`\nlocal user-profile paths (left alone on purpose): ${pathHits}`);
if (mode === 'apply') {
  console.log(`\nAPPLIED: ${changedFiles} file(s) rewritten, ${pending} redaction(s) found and replaced.`);
} else {
  console.log(`\n${mode.toUpperCase()}: nothing written. ${pending} redaction(s) ${pending ? 'would be made' : 'needed'}.`);
  if (mode === 'scan' && pending) process.exitCode = 1;
}
