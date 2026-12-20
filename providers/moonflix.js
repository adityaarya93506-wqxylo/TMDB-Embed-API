// Moonflix player ka stream API -> direct HLS/MP4 (multi-audio, multi-quality).
// moonflix.website ka player sirf TMDB id se ek JSON API (/api/stream) bulata hai; wahi yahan direct use hota hai.
const axios = require('axios');
const { enrichHls } = require('../utils/hlsInfo');

const MAIN_API = 'https://moon2377-001-site1.itempurl.com/api/stream';
const BACKUP_API = 'https://vidzy-0aej.onrender.com/api/stream';
const MAIN_REFERER = 'https://embed.filmu.in/';
const BACKUP_REFERER = 'https://player.vidzee.wtf/';
const UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';


// Alag CDN hosts alag Referer maangte hain (kuch sirf bina Referer ke chalte hain, kuch sirf filmu Referer ke saath).
// Har stream ko dono tarike se try karte hain: jo 200/206 de wahi headers rakhte hain aur stream `_alive` mark hoti hai.
// Agar dono fail hon (jaise Moonflix ka purana cached link "invalid or expired" 401 de) to stream `_alive=false` -> hata di jati hai.
async function pickWorkingHeaders(stream) {
  stream._alive = false;
  const withRef = stream.headers;
  const noRef = { 'User-Agent': UA };
  for (const h of [withRef, noRef]) {
    try {
      const r = await axios.get(stream.url, {
        headers: { ...h, Range: 'bytes=0-0' }, timeout: 6000, responseType: 'arraybuffer',
        maxContentLength: 5e6, validateStatus: () => true
      });
      if (r.status === 200 || r.status === 206) { stream.headers = h; stream._alive = true; return; }
    } catch { /* agla tarika */ }
  }
}

// rousav CDN Cloudflare Worker ke IP ko 403 deta hai, par Render ke IP ko nahi. Isliye in streams ko Render ke apne proxy
// (/m3u8-proxy) se guzarte hain; Cloudflare worker phir Render ke URL ko proxy karta hai.
function renderBase() {
  return (process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
}
function viaRenderProxy(streams) {
  const base = renderBase();
  if (!base) return streams;
  return streams.map((s) => {
    let host = '';
    try { host = new URL(s.url).hostname; } catch { return s; }
    if (s.type !== 'hls') return s; // sab HLS streams Render ke proxy se (rousav aur proxy.vidbolt.xyz dono Cloudflare worker ko 403 dete hain)
    const hParam = s.headers && Object.keys(s.headers).length ? `&headers=${encodeURIComponent(JSON.stringify(s.headers))}` : '';
    const { headers, ...rest } = s;
    return { ...rest, url: `${base}/m3u8-proxy?url=${encodeURIComponent(s.url)}${hParam}`, type: 'hls' };
  });
}

function kindOf(url) {
  if (/\.m3u8(\?|$)/i.test(url)) return 'hls';
  if (/\.(mp4|mkv)(\?|$)/i.test(url)) return 'mp4';
  return undefined;
}

function mk(url, referer, label, quality) {
  return {
    name: 'Moonflix',
    title: `Moonflix - ${label}`,
    url,
    type: kindOf(url),
    quality: quality || 'Auto',
    headers: { 'User-Agent': UA, 'Referer': referer, 'Origin': referer.replace(/\/$/, '') },
    provider: 'Moonflix'
  };
}

async function getMoonflixStreams(tmdbId, mediaType = 'movie', season = null, episode = null) {
  const isMovie = mediaType === 'movie';
  const params = new URLSearchParams({ tmdb: String(tmdbId) });
  if (isMovie) params.set('type', 'movie');
  else { params.set('s', String(season || 1)); params.set('e', String(episode || 1)); }

  const out = [];
  try {
    const r = await axios.get(`${MAIN_API}?${params}`, {
      headers: { 'User-Agent': UA, 'Accept': 'application/json' }, timeout: 20000
    });
    const d = r.data || {};
    if (d.available !== false) {
      const seen = new Set();
      (d.sources || []).forEach((s, i) => {
        if (!s || !/^https?:\/\//.test(s.url || '') || seen.has(s.url)) return;
        seen.add(s.url);
        out.push(mk(s.url, MAIN_REFERER, `${d.server || 'main'}${(d.sources || []).length > 1 ? ' ' + (i + 1) : ''}`, s.quality));
      });
    }
  } catch (e) {
    console.log(`[Moonflix] main API failed: ${e.message}`);
  }

  await Promise.all(out.map(pickWorkingHeaders));
  let live = out.filter((x) => x._alive);

  if (!live.length) {
    // main API ne kuch nahi diya ya uska link expire hai -> backup API try karo
    const backup = [];
    try {
      const bp = new URLSearchParams({ type: isMovie ? 'movie' : 'tv', tmdb: String(tmdbId) });
      if (!isMovie) { bp.set('s', String(season || 1)); bp.set('e', String(episode || 1)); }
      const r = await axios.get(`${BACKUP_API}?${bp}`, { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, timeout: 20000 });
      const d = r.data || {};
      const u = d.m3u8 || (d.sources || []).find(x => x && x.url)?.url;
      if (d.available !== false && /^https?:\/\//.test(u || '')) backup.push(mk(u, BACKUP_REFERER, 'backup', undefined));
    } catch (e) {
      console.log(`[Moonflix] backup API failed: ${e.message}`);
    }
    await Promise.all(backup.map(pickWorkingHeaders));
    live = backup.filter((x) => x._alive);
  }

  live.forEach((x) => { delete x._alive; });
  await enrichHls(live);
  return viaRenderProxy(live);
}

module.exports = { getMoonflixStreams };
