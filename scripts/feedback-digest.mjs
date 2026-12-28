#!/usr/bin/env node
// Read the RUBHYSANT feedback inbox and print a triage digest.
// Usage:
//   node scripts/feedback-digest.mjs --data data/universe.json
//   node scripts/feedback-digest.mjs --api http://127.0.0.1:8787 --token <owner-token>
//   node scripts/feedback-digest.mjs --data data/universe.json --markdown
//   node scripts/feedback-digest.mjs --data data/universe.json --create-issues
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(name);
const REPO = 'tonhabits/rubhysant';
const dataPath = opt('--data', 'data/universe.json');
const apiBase = opt('--api');
const token = opt('--token', process.env.RUBHYSANT_TOKEN || '');
const asJson = flag('--json');
const asMarkdown = flag('--markdown');
const createIssues = flag('--create-issues');

function githubUrl(f) {
  const template = f.kind === 'bug' ? 'bug_report.yml' : 'feature_request.yml';
  const body = f.body + '\n\n— ' + (f.user_name || 'Anonim') + '\nHalaman: ' + (f.page || '-') + '\nKontak: ' + (f.contact || '-');
  return 'https://github.com/' + REPO + '/issues/new?template=' + template + '&title=' + encodeURIComponent(f.title) + '&body=' + encodeURIComponent(body);
}

async function loadItems() {
  if (apiBase) {
    if (!token) throw new Error('--api requires --token (owner bearer token) or RUBHYSANT_TOKEN');
    const res = await fetch(apiBase.replace(/\/$/, '') + '/api/feedback/inbox', { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) throw new Error('inbox request failed: HTTP ' + res.status);
    const data = await res.json();
    return data.items || [];
  }
  const raw = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  return (raw.feedback || []).filter((f) => !f.archived).map((f) => ({ ...f, votes: Array.isArray(f.votes) ? f.votes.length : (f.votes || 0) }));
}

function counts(items) {
  const byStatus = {};
  const byKind = {};
  for (const f of items) {
    byStatus[f.status || 'new'] = (byStatus[f.status || 'new'] || 0) + 1;
    byKind[f.kind || 'other'] = (byKind[f.kind || 'other'] || 0) + 1;
  }
  const open = items.filter((f) => !['fixed', 'closed', 'declined'].includes(f.status || 'new')).length;
  const unread = items.filter((f) => !f.seen_by_owner).length;
  return { total: items.length, open, unread, byStatus, byKind };
}

function markdown(items, c) {
  const lines = [];
  lines.push('# RUBHYSANT feedback digest');
  lines.push('');
  lines.push('**' + c.total + ' items** · ' + c.open + ' open · ' + c.unread + ' unread');
  lines.push('');
  lines.push('| Status | Count |');
  lines.push('| --- | --- |');
  for (const [k, v] of Object.entries(c.byStatus)) lines.push('| ' + k + ' | ' + v + ' |');
  lines.push('');
  const openItems = items.filter((f) => !['fixed', 'closed', 'declined'].includes(f.status || 'new'));
  openItems.sort((a, b) => (b.votes || 0) - (a.votes || 0) || (b.created_at || 0) - (a.created_at || 0));
  for (const f of openItems) {
    lines.push('## [' + (f.kind || 'other') + '] ' + f.title);
    lines.push('- Status: **' + (f.status || 'new') + '** · Priority: ' + (f.priority || 'normal') + ' · Votes: ' + (f.votes || 0));
    lines.push('- From: ' + (f.user_name || 'Anonim') + (f.contact ? ' (' + f.contact + ')' : '') + ' · Page: ' + (f.page || '-'));
    lines.push('- GitHub: ' + (f.github_url || githubUrl(f)));
    if (f.owner_note) lines.push('- Owner note: ' + f.owner_note);
    lines.push('');
    lines.push(f.body || '');
    lines.push('');
  }
  return lines.join('\n');
}

const items = await loadItems();
const c = counts(items);
if (asJson) {
  console.log(JSON.stringify({ counts: c, items }, null, 2));
  process.exit(0);
}
if (asMarkdown) {
  console.log(markdown(items, c));
  process.exit(0);
}
console.log('RUBHYSANT feedback digest — ' + c.total + ' items (' + c.open + ' open, ' + c.unread + ' unread)');
console.log('by status:', JSON.stringify(c.byStatus));
console.log('by kind:  ', JSON.stringify(c.byKind));
const fresh = items.filter((f) => (f.status || 'new') === 'new');
if (!fresh.length) console.log('\nNo new feedback. Keep shipping!');
for (const f of fresh) {
  console.log('\n• [' + (f.kind || 'other') + '] ' + f.title + ' — ' + (f.user_name || 'Anonim') + ' · ' + (f.votes || 0) + ' votes · ' + f.id);
  console.log('  ' + String(f.body || '').replace(/\s+/g, ' ').slice(0, 180));
  console.log('  ' + (f.github_url || githubUrl(f)));
}
if (createIssues) {
  const existingByFeedbackId = new Map();
  try {
    const existing = JSON.parse(execFileSync('gh', ['issue', 'list', '--repo', REPO, '--state', 'all', '--limit', '1000', '--json', 'number,title,body,url'], { encoding: 'utf8' }) || '[]');
    for (const issue of existing) {
      const match = String(issue.body || '').match(/Feedback id:\s*(\S+)/);
      if (match) existingByFeedbackId.set(match[1], issue);
    }
  } catch (e) {
    console.error('gh issue list failed; cannot check for existing issues: ' + (e.message || e));
  }
  for (const f of fresh) {
    const existing = existingByFeedbackId.get(f.id);
    if (existing) {
      console.log('issue already exists for ' + f.id + ':', existing.url);
      continue;
    }
    const label = f.kind === 'bug' ? 'bug' : 'enhancement';
    const body = (f.body || '') + '\n\n— ' + (f.user_name || 'Anonim') + '\nHalaman: ' + (f.page || '-') + '\nKontak: ' + (f.contact || '-') + '\nFeedback id: ' + f.id;
    try {
      const out = execFileSync('gh', ['issue', 'create', '--repo', REPO, '--title', '[' + (f.kind || 'feedback') + '] ' + f.title, '--body', body, '--label', label], { encoding: 'utf8' });
      console.log('created issue:', out.trim());
    } catch (e) {
      console.error('gh issue create failed for ' + f.id + ': ' + (e.message || e));
    }
  }
}
