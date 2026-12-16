#!/usr/bin/env node
/**
 * netmirror.movie (pehle netmirror.live, ab redirect hota hai) ke embed server list par nazar rakhta hai.
 * Naya server judne / koi server hatne / URL badalne par diff likhta hai (netmirror-diff.md)
 * aur GitHub Actions ke liye `changed=true` output deta hai (workflow issue khol deta hai).
 *
 *   node scripts/watch-netmirror-embeds.js
 * ENV: NETMIRROR_PLAY_URL  (default: ek known play page)
 */
const fs = require('fs');
const path = require('path');

const PAGE = process.env.NETMIRROR_PLAY_URL ||
  'https://netmirror.movie/play/2848239607093808728?dp=rrr-0GHAuwZXoo3&t=RRR';
const SNAP = path.join(__dirname, '..', 'data', 'netmirror-embeds.json');
const DIFF_MD = path.join(process.cwd(), 'netmirror-diff.md');
const UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

// Jo servers hum already handle karte hain / jaan-bujh ke chhod rakhe hain
const KNOWN = {
  'embed.vidrift.net': 'vidrift (app: autoEmbed extractor)',
  'vidly.pro': 'vidly (app: autoEmbed extractor)',
  'player.moonflix.website': 'moonflix (server + app)',
  'player.vidgold.net': 'SKIPPED - token handshake',
  'vidbolt.xyz': 'SKIPPED - Cloudflare challenge',
  'vumeto.xyz': 'SKIPPED - activation check',
  'playapi1.pages.dev': 'DEAD - player script 404'
};

function setOutput(k, v) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  console.log(`[output] ${k}=${v}`);
}

const unescapeHtml = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function hostOf(entry) {
  const u = Object.values(entry).find(v => typeof v === 'string' && /^https?:\/\//.test(v));
  if (!u) return null;
  try { return new URL(u.replace(/\{[a-z]+\}/gi, '1')).hostname; } catch { return null; }
}

async function main() {
  const res = await fetch(PAGE, { headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*' } });
  const html = await res.text();
  if (!res.ok) throw new Error(`netmirror.live HTTP ${res.status}`);
  if (/Just a moment|cf-challenge/i.test(html.slice(0, 4000))) throw new Error('Cloudflare challenge page mila (runner IP block)');
  const m = html.match(/data-embeds="([^"]+)"/);
  if (!m) throw new Error('data-embeds nahi mila - netmirror.live ka page layout badal gaya ho sakta hai');
  const list = JSON.parse(unescapeHtml(m[1]));
  if (!Array.isArray(list) || !list.length) throw new Error('embed list khali hai');

  const cur = {};
  for (const e of list) {
    const host = hostOf(e);
    if (host) cur[host] = e;
  }
  const hadSnap = fs.existsSync(SNAP);
  const prev = hadSnap ? JSON.parse(fs.readFileSync(SNAP, 'utf8')).servers : {};

  const added = Object.keys(cur).filter(h => !(h in prev));
  const removed = Object.keys(prev).filter(h => !(h in cur));
  const changed = Object.keys(cur).filter(h => h in prev && JSON.stringify(cur[h]) !== JSON.stringify(prev[h]));

  fs.writeFileSync(SNAP, JSON.stringify({ checkedFrom: PAGE, servers: cur }, null, 2) + '\n');

  if (!hadSnap) {
    console.log(`Baseline bana diya (${Object.keys(cur).length} servers).`);
    setOutput('changed', 'false');
    return;
  }
  if (!added.length && !removed.length && !changed.length) {
    console.log('Koi badlav nahi.');
    setOutput('changed', 'false');
    return;
  }

  const line = (h, e) => `- \`${h}\` - ${KNOWN[h] || '**NAYA - abhi koi provider nahi**'}\n  - template: \`${e.m || ''}\`${e.tag ? `, tag: ${e.tag}` : ''}${e.sb !== undefined ? `, sandbox: ${e.sb}` : ''}`;
  let md = `NetMirror (netmirror.live) ke embed servers badle hain.\n\nCheck kiya: ${PAGE}\n`;
  if (added.length) md += `\n### Naye servers\n${added.map(h => line(h, cur[h])).join('\n')}\n`;
  if (removed.length) md += `\n### Hataye gaye\n${removed.map(h => `- \`${h}\` - ${KNOWN[h] || 'pata nahi'}`).join('\n')}\n`;
  if (changed.length) md += `\n### Badle hue (URL/tag/sandbox)\n${changed.map(h => line(h, cur[h])).join('\n')}\n`;
  md += `\nAgla kadam: naye server ka embed page dekho, stream ka rasta mile to provider jodo.\n`;
  fs.writeFileSync(DIFF_MD, md);
  console.log(md);
  setOutput('changed', 'true');
}

main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
