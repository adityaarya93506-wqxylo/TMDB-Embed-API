// HLS master playlist se audio tracks (multi-audio) aur quality levels nikalta hai,
// taaki stream list me "5 audio: English, Hindi..." dikhe.
const axios = require('axios');

function attr(line, key) {
  const m = line.match(new RegExp(`(?:^|,)${key}=("([^"]*)"|[^,]*)`));
  return m ? (m[2] !== undefined ? m[2] : m[1]) : '';
}

async function describeHls(url, headers = {}, timeout = 6000) {
  try {
    const r = await axios.get(url, {
      headers, timeout, responseType: 'text', transformResponse: [d => d], maxContentLength: 2e6
    });
    const t = String(r.data || '');
    if (!t.startsWith('#EXTM3U')) return null;
    const audio = [];
    const seen = new Set();
    for (const line of t.split('\n')) {
      if (!line.startsWith('#EXT-X-MEDIA:') || !/TYPE=AUDIO/.test(line)) continue;
      const name = attr(line, 'NAME').replace(/^\d+\.\s*/, '').trim();
      const lang = attr(line, 'LANGUAGE');
      const key = `${name}|${lang}`;
      if (!name || seen.has(key)) continue;
      seen.add(key);
      audio.push({ name, lang });
    }
    const heights = [...new Set([...t.matchAll(/RESOLUTION=\d+x(\d+)/g)].map(m => Number(m[1])))].sort((a, b) => b - a);
    return { audio, heights };
  } catch {
    return null;
  }
}

// stream object me audio/quality info jodo (title me bhi dikhe)
async function enrichHls(streams, maxCount = 4) {
  await Promise.all(streams.slice(0, maxCount).map(async (s) => {
    if (s.type !== 'hls') return;
    const info = await describeHls(s.url, s.headers || {});
    if (!info) return;
    if (info.audio.length) {
      s.audioTracks = info.audio;
      const names = info.audio.map(a => a.name);
      s.title = `${s.title} · ${info.audio.length} audio (${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''})`;
    }
    if (info.heights.length) {
      s.qualities = info.heights;
      s.quality = `${info.heights[0]}p`;
    }
  }));
  return streams;
}

module.exports = { describeHls, enrichHls };
