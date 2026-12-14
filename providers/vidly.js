// Vidly embed player -> direct HLS (Next.js page ke andar se m3u8 nikalta hai)
const axios = require('axios');
const { enrichHls } = require('../utils/hlsInfo');

const BASE = 'https://vidly.pro';
const UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

async function getVidlyStreams(tmdbId, mediaType = 'movie', season = null, episode = null) {
  const path = mediaType === 'movie'
    ? `/movie/${tmdbId}`
    : `/tv/${tmdbId}/${season || 1}/${episode || 1}`;
  try {
    const res = await axios.get(`${BASE}${path}`, {
      headers: { 'User-Agent': UA, 'Referer': 'https://netmirror.live/', 'Accept': 'text/html,*/*' },
      timeout: 24000, responseType: 'text', transformResponse: [d => d]
    });
    const html = String(res.data || '').replace(/\\\//g, '/').replace(/\\u0026/g, '&');
    const urls = [...new Set(html.match(/https?:\/\/[^"'\s<>\\]+?\.m3u8[^"'\s<>\\]*/g) || [])];
    if (!urls.length) { console.log('[Vidly] no m3u8 in page'); return []; }
    const headers = { 'User-Agent': UA, 'Referer': `${BASE}/`, 'Origin': BASE };
    const list = urls.map((url, i) => ({
      name: 'Vidly',
      title: urls.length > 1 ? `Vidly - Server ${i + 1}` : 'Vidly - Auto',
      url,
      type: 'hls',
      quality: 'Auto',
      headers,
      provider: 'Vidly'
    }));
    return await enrichHls(list);
  } catch (e) {
    console.log(`[Vidly] failed: ${e.message}`);
    return [];
  }
}

module.exports = { getVidlyStreams };
