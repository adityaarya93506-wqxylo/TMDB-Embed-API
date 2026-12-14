// Vidrift embed player -> direct HLS (embed page ke andar se stream URL nikalta hai, iframe ki zaroorat nahi)
const axios = require('axios');
const { enrichHls } = require('../utils/hlsInfo');

const BASE = 'https://embed.vidrift.net';
const UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

// html me `"key":[ ... ]` ya `"key":"..."` ko balanced bracket se nikalo
function extractJson(html, key) {
  const i = html.indexOf(`"${key}":`);
  if (i < 0) return null;
  let j = i + key.length + 3;
  while (html[j] === ' ') j++;
  const open = html[j];
  if (open === '"') {
    const m = html.slice(j).match(/^"((?:[^"\\]|\\.)*)"/);
    return m ? JSON.parse(`"${m[1]}"`) : null;
  }
  if (open !== '[' && open !== '{') return null;
  const close = open === '[' ? ']' : '}';
  let depth = 0, inStr = false, esc = false;
  for (let k = j; k < html.length; k++) {
    const c = html[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) { try { return JSON.parse(html.slice(j, k + 1)); } catch { return null; } }
  }
  return null;
}

async function getVidriftStreams(tmdbId, mediaType = 'movie', season = null, episode = null) {
  const path = mediaType === 'movie'
    ? `/embed/movie/${tmdbId}`
    : `/embed/tv/${tmdbId}/${season || 1}/${episode || 1}`;
  try {
    const res = await axios.get(`${BASE}${path}`, {
      headers: { 'User-Agent': UA, 'Referer': 'https://netmirror.live/', 'Accept': 'text/html,*/*' },
      timeout: 15000, responseType: 'text', transformResponse: [d => d]
    });
    const html = String(res.data || '');
    const main = extractJson(html, 'bigbangUrl');
    const backup = extractJson(html, 'bigbangFallback');
    if (!main && !backup) { console.log('[Vidrift] no stream url in embed page'); return []; }

    const subs = (extractJson(html, 'bigbangSubtitles') || [])
      .filter(s => s && /^https?:\/\//.test(s.url || ''))
      .map(s => ({ url: s.url, lang: s.lang, label: s.label }));

    const headers = { 'User-Agent': UA, 'Referer': `${BASE}/`, 'Origin': BASE };
    const seen = new Set();
    const list = [main, backup].filter(u => u && !seen.has(u) && seen.add(u)).map((url, i) => ({
      name: 'Vidrift',
      title: i === 0 ? 'Vidrift - Auto' : 'Vidrift - Backup CDN',
      url,
      type: 'hls',
      quality: 'Auto',
      headers,
      subtitles: subs,
      provider: 'Vidrift'
    }));
    return await enrichHls(list);
  } catch (e) {
    console.log(`[Vidrift] failed: ${e.message}`);
    return [];
  }
}

module.exports = { getVidriftStreams };
