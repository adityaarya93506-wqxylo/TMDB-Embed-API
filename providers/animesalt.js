// AnimeSalt (animesalt.cx): anime, aksar multi-audio (Japanese/English/Hindi/Tamil/Telugu).
// TMDB id -> title -> animesalt search -> episode/movie page -> "playX" player ka getVideo API -> HLS master (multi-audio).
// Abyss server (Server 2) jaan-bujh ke nahi liya: uska source encrypted hai aur sirf abyss.to hostname par decrypt hota hai.
const axios = require('axios');
const cheerio = require('cheerio');
const { getDetails } = require('../utils/tmdb');
const { findBestMatchWithRetry, buildRetryTitleVariants } = require('../utils/titleMatch');
const { enrichHls } = require('../utils/hlsInfo');
const { viaRenderProxy } = require('../utils/renderProxy');

const BASE = 'https://animesalt.cx';
const UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

// animesalt.cx kuch datacenter IPs (Render) ko 403 deta hai. Pages (GET) ke liye pehle seedha try karte hain, 403/error par
// aapke Cloudflare worker ke /api/proxy se (worker ka IP block nahi hota). Worker URL env `CF_WORKER_URL` se badal sakte ho.
const WORKER = (process.env.CF_WORKER_URL || 'https://twilight-smoke-5ba9.adityaarya93506.workers.dev').replace(/\/$/, '');

async function fetchHtml(url) {
  try {
    const r = await axios.get(url, http());
    return String(r.data || '');
  } catch (e) {
    const blocked = !e.response || e.response.status === 403 || e.response.status >= 500;
    if (!blocked) throw e;
    const r = await axios.get(`${WORKER}/api/proxy?url=${encodeURIComponent(url)}`, http({ headers: { 'User-Agent': 'Mozilla/5.0' } }));
    return String(r.data || '');
  }
}

const http = (extra = {}) => ({ headers: { 'User-Agent': UA, 'Referer': `${BASE}/`, ...(extra.headers || {}) }, timeout: 15000, ...extra, responseType: 'text', transformResponse: [d => d] });

async function searchSite(q) {
  const html = await fetchHtml(`${BASE}/?s=${encodeURIComponent(q)}`);
  const $ = cheerio.load(html);
  const seen = new Set();
  const out = [];
  $('a[href*="/series/"], a[href*="/movies/"]').each((_, a) => {
    const link = $(a).attr('href');
    if (!link || seen.has(link) || !link.startsWith(BASE)) return;
    const box = $(a).closest('li');
    const title = (box.find('.entry-title').first().text() || $(a).text()).replace(/\s+/g, ' ').trim();
    if (!title) return;
    seen.add(link);
    out.push({ title, link, type: link.includes('/movies/') ? 'movie' : 'series' });
  });
  return out;
}

async function playXVideo(pageUrl) {
  const html = await fetchHtml(pageUrl);
  const m = html.match(/https:\/\/([a-z0-9.\-]+)\/video\/([a-f0-9]{32})/i);
  if (!m) return null;
  const [, host, id] = m;
  const body = new URLSearchParams({ hash: id, r: `${BASE}/` }).toString();
  const r = await axios.post(`https://${host}/player/index.php?data=${id}&do=getVideo`, body, {
    headers: { 'User-Agent': UA, 'Referer': `https://${host}/video/${id}`, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000
  });
  const d = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  const url = d && d.hls ? (d.securedLink || d.videoSource) : null;
  return /^https?:\/\//.test(url || '') ? { url, host } : null;
}

async function getAnimesaltStreams(tmdbId, mediaType = 'movie', season = null, episode = null) {
  const isMovie = mediaType === 'movie';
  try {
    const details = await getDetails(isMovie ? 'movie' : 'tv', tmdbId);
    if (!details) return [];
    // Sirf anime: Animation genre (16) ya Japanese original language. Baaki titles par bekar search se bachne ke liye.
    const isAnime = (details.genres || []).some(g => g.id === 16) || details.original_language === 'ja';
    if (!isAnime) return [];

    const title = isMovie ? details.title : details.name;
    const originalTitle = isMovie ? details.original_title : details.original_name;
    const year = Number(String(isMovie ? details.release_date : details.first_air_date || '').slice(0, 4)) || undefined;

    const variants = buildRetryTitleVariants({ title, originalTitle });
    const match = await findBestMatchWithRetry(
      { title, year, type: isMovie ? 'movie' : 'series' },
      variants,
      async (q) => (await searchSite(q)).filter(x => x.type === (isMovie ? 'movie' : 'series')),
      { provider: 'animesalt', quiet: true }
    );
    if (!match.best) return [];

    let pageUrl = match.best.link;
    if (!isMovie) {
      const slug = pageUrl.replace(/\/$/, '').split('/').pop();
      pageUrl = `${BASE}/episode/${slug}-${season || 1}x${episode || 1}/`;
    }
    const vid = await playXVideo(pageUrl);
    if (!vid) return [];

    const stream = {
      name: 'AnimeSalt',
      title: `AnimeSalt - ${match.best.title}`,
      url: vid.url,
      type: 'hls',
      quality: 'Auto',
      headers: { 'User-Agent': UA },
      provider: 'AnimeSalt'
    };
    await enrichHls([stream]);
    return viaRenderProxy([stream]);
  } catch (e) {
    console.log(`[AnimeSalt] failed: ${e.message}`);
    return [];
  }
}

module.exports = { getAnimesaltStreams };
