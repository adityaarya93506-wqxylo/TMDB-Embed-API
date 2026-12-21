// Kuch CDN hosts Cloudflare Worker ke IP ko 403 dete hain par Render ko nahi.
// Aise HLS streams ko Render ke apne /m3u8-proxy se guzarte hain (Cloudflare worker phir Render ke URL ko proxy karta hai).
function renderBase() {
  return (process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
}

function viaRenderProxy(streams) {
  const base = renderBase();
  if (!base) return streams;
  return streams.map((s) => {
    if (s.type !== 'hls') return s;
    const hParam = s.headers && Object.keys(s.headers).length ? `&headers=${encodeURIComponent(JSON.stringify(s.headers))}` : '';
    const { headers, ...rest } = s;
    return { ...rest, url: `${base}/m3u8-proxy?url=${encodeURIComponent(s.url)}${hParam}`, type: 'hls' };
  });
}

module.exports = { viaRenderProxy };
