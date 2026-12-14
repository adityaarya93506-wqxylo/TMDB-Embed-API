// Nitno (Vidout) player: stream links ek public GitHub data repo se aate hain (hls/movie/<id>, hls/tv/<id>/S<n>.json).
// Sirf kuch titles ka data hota hai; jo mile wo multi-audio HLS hota hai.
const axios = require('axios');
const { enrichHls } = require('../utils/hlsInfo');

const DATA = 'https://raw.githubusercontent.com/Watchout2025/api/refs/heads/main';
const REFERER = 'https://vidout.pages.dev/';
const UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

async function getText(url, timeout = 8000) {
  try {
    const r = await axios.get(url, { headers: { 'User-Agent': UA }, timeout, responseType: 'text', transformResponse: [d => d] });
    return String(r.data || '').trim();
  } catch (e) {
    if (e.response && e.response.status === 404) return null;
    throw e;
  }
}

function usable(u) {
  if (!/^https?:\/\//.test(u || '') || u.includes('#')) return false;
  const l = u.toLowerCase();
  // .txt master sirf tab chalta hai jab /hls3/, /hls/ ya /play/ ho (player bhi yahi rule lagata hai)
  if (l.endsWith('.txt') && !['/hls3/', '/hls/', '/play'].some(x => l.includes(x))) return false;
  return true;
}

async function getNitnoStreams(tmdbId, mediaType = 'movie', season = null, episode = null) {
  try {
    let link;
    if (mediaType === 'movie') {
      link = await getText(`${DATA}/hls/movie/${tmdbId}`);
    } else {
      const raw = await getText(`${DATA}/hls/tv/${tmdbId}/S${season || 1}.json`);
      if (!raw) return [];
      try { link = JSON.parse(raw)[String(episode || 1)]; } catch { return []; }
    }
    link = (link || '').trim();
    if (!usable(link)) return [];

    // /hls3/ links ka CDN domain evdomain.txt se badalta rehta hai
    if (link.includes('/hls3/')) {
      try {
        const ev = await getText(`${DATA}/evdomain.txt`, 3000);
        const evo = new URL(ev).origin;
        const u = new URL(link);
        if (u.protocol === 'https:' || u.protocol === 'http:') link = evo + link.slice(u.origin.length);
      } catch { /* purana domain hi rehne do */ }
    }

    const stream = {
      name: 'Nitno',
      title: 'Nitno',
      url: link,
      type: 'hls',
      quality: 'Auto',
      headers: { 'User-Agent': UA, 'Referer': REFERER, 'Origin': REFERER.replace(/\/$/, '') },
      provider: 'Nitno'
    };
    await enrichHls([stream]);
    return [stream];
  } catch (e) {
    console.log(`[Nitno] failed: ${e.message}`);
    return [];
  }
}

module.exports = { getNitnoStreams };
