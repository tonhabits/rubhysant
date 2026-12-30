#!/usr/bin/env node
// i18n gate: the two dictionaries must stay in step and every literal `t('key')`
// in the web client must resolve in both languages.
//
// Why this exists: a missing key does not throw - `t()` falls back to the key
// itself, so the Studio's replay card shipped with the heading "studio.replay"
// in both Indonesian and English. Nothing in the test suite could see it,
// because no test ever looked at the dictionary.
//
// Usage: node scripts/check-i18n.mjs [--root <dir>]
// Exits 0 when clean, 1 with one line per problem otherwise.

import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const rootArg = argv.indexOf('--root');
const root = path.resolve(rootArg >= 0 ? argv[rootArg + 1] : process.cwd());
const i18nPath = path.join(root, 'web/js/i18n.js');

const problems = [];

function readDicts(src) {
  const idStart = src.indexOf('  id: {');
  const enStart = src.indexOf('  en: {');
  if (idStart < 0 || enStart < 0 || enStart < idStart) {
    problems.push('i18n.js: could not find the id and en dictionaries');
    return { id: new Map(), en: new Map() };
  }
  const blocks = { id: src.slice(idStart, enStart), en: src.slice(enStart) };
  const out = {};
  for (const [lang, block] of Object.entries(blocks)) {
    const map = new Map();
    const dups = new Set();
    for (const m of block.matchAll(/'([a-zA-Z0-9_.]+)':\s*'((?:[^'\\]|\\.)*)'/g)) {
      const [, key, value] = m;
      if (map.has(key)) dups.add(key);
      map.set(key, value);
    }
    for (const key of dups) problems.push(`i18n.js: duplicate key in ${lang}: ${key}`);
    for (const [key, value] of map) {
      if (!value.trim()) problems.push(`i18n.js: empty ${lang} string for ${key}`);
    }
    out[lang] = map;
  }
  return out;
}

function walk(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, acc);
    else if (entry.name.endsWith('.js')) acc.push(p);
  }
  return acc;
}

const src = fs.readFileSync(i18nPath, 'utf8');
const dicts = readDicts(src);

for (const [a, b] of [['id', 'en'], ['en', 'id']]) {
  for (const key of dicts[a].keys()) {
    if (!dicts[b].has(key)) problems.push(`i18n.js: ${key} exists in ${a} but not in ${b}`);
  }
}

// Every literal key handed to t() must exist. Dynamic calls such as
// t('auth.submit.' + tab) are skipped on purpose: they are not literal keys.
const used = new Map();
const jsDir = path.join(root, 'web/js');
for (const file of walk(jsDir, [])) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\bt\(\s*'([^']+)'\s*[,)]/g)) {
    const key = m[1];
    if (!used.has(key)) used.set(key, path.relative(root, file));
  }
}
for (const [key, file] of used) {
  for (const lang of ['id', 'en']) {
    if (!dicts[lang].has(key)) problems.push(`missing ${lang} string for t('${key}') used in ${file}`);
  }
}

// Server notifications name their text with a `notif.*` key that the client
// renders through notifText() (title = key, body = key + '.body'). Those keys
// are never handed to a literal t() call, so they need their own check: every
// `notif.*` key the Rust server emits must exist in both dictionaries, and the
// `.body` variant too when the key is a notification name.
const serverKeys = new Map();
const rsFiles = [];
(function walkRs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkRs(p);
    else if (entry.name.endsWith('.rs')) rsFiles.push(p);
  }
})(path.join(root, 'crates'));
// `act.*` is the same idea one layer over: the live activity feed the server
// broadcasts and returns in GET /api/universe, rendered by activityText().
const actKeys = new Map();
// `rank.*` is the same idea for the rank title the server writes next to the
// Indonesian one (`rank_key`), rendered by rankText().
const rankKeys = new Map();
// `err.*` is the same idea for an API error: the server sends `error` (the
// Indonesian sentence) plus `error_key`, rendered by errorText().
const errKeys = new Map();
// `chat.seed.*` is the same idea for an archived chat line: the server sends
// the Indonesian `body` plus a `key` in chat.seed.*, rendered by chatText().
const chatKeys = new Map();
// `bot.title.*` is the same idea for an Archivist's role title: the server
// sends the Indonesian `title` plus a `title_key`, rendered by titleText().
const botTitleKeys = new Map();
for (const file of rsFiles) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/"(notif\.[A-Za-z0-9_.]+)"/g)) {
    const key = m[1];
    if (!serverKeys.has(key)) serverKeys.set(key, path.relative(root, file));
  }
  for (const m of text.matchAll(/"(act\.[A-Za-z0-9_.]+)"/g)) {
    const key = m[1];
    if (!actKeys.has(key)) actKeys.set(key, path.relative(root, file));
  }
  for (const m of text.matchAll(/"(rank\.[A-Za-z0-9_.]+)"/g)) {
    const key = m[1];
    if (!rankKeys.has(key)) rankKeys.set(key, path.relative(root, file));
  }
  for (const m of text.matchAll(/"(err\.[A-Za-z0-9_.]+)"/g)) {
    const key = m[1];
    if (!errKeys.has(key)) errKeys.set(key, path.relative(root, file));
  }
  for (const m of text.matchAll(/"(chat\.seed\.[A-Za-z0-9_.]+)"/g)) {
    const key = m[1];
    if (!chatKeys.has(key)) chatKeys.set(key, path.relative(root, file));
  }
  for (const m of text.matchAll(/"(bot\.title\.[A-Za-z0-9_.]+)"/g)) {
    const key = m[1];
    if (!botTitleKeys.has(key)) botTitleKeys.set(key, path.relative(root, file));
  }
}
for (const [key, file] of errKeys) {
  for (const lang of ['id', 'en']) {
    if (!dicts[lang].has(key)) problems.push(`missing ${lang} string for API error '${key}' used in ${file}`);
  }
}
for (const [key, file] of chatKeys) {
  for (const lang of ['id', 'en']) {
    if (!dicts[lang].has(key)) problems.push(`missing ${lang} string for archived chat '${key}' used in ${file}`);
  }
}
for (const [key, file] of botTitleKeys) {
  for (const lang of ['id', 'en']) {
    if (!dicts[lang].has(key)) problems.push(`missing ${lang} string for Archivist title '${key}' used in ${file}`);
  }
}
for (const [key, file] of rankKeys) {
  for (const lang of ['id', 'en']) {
    if (!dicts[lang].has(key)) problems.push(`missing ${lang} string for rank title '${key}' used in ${file}`);
  }
}
for (const [key, file] of actKeys) {
  for (const lang of ['id', 'en']) {
    if (!dicts[lang].has(key)) problems.push(`missing ${lang} string for server activity '${key}' used in ${file}`);
  }
}
for (const [key, file] of serverKeys) {
  for (const lang of ['id', 'en']) {
    if (!dicts[lang].has(key)) problems.push(`missing ${lang} string for server notification '${key}' used in ${file}`);
  }
  // A notification name (not a reason key and not already a body) carries a
  // body string as well: the server never sends a body key, the client derives
  // it from the title key.
  if (!key.startsWith('notif.why.') && !key.endsWith('.body')) {
    for (const lang of ['id', 'en']) {
      const hasBody = key === 'notif.feedback.reply' ? true : dicts[lang].has(key + '.body');
      if (!hasBody) problems.push(`missing ${lang} string for server notification body '${key}.body' used in ${file}`);
    }
  }
}


if (problems.length) {
  for (const p of problems) console.error('FAIL ' + p);
  console.error(`i18n check failed: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`i18n ok: ${dicts.id.size} keys in id and ${dicts.en.size} in en, ${used.size} literal t() keys all resolve, ${serverKeys.size} server notification keys, ${actKeys.size} activity keys, ${rankKeys.size} rank keys, ${chatKeys.size} archived chat keys, ${botTitleKeys.size} Archivist title keys and ${errKeys.size} API error keys resolve`);
