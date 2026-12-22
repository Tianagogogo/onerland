// Cloudflare Pages Function: /api/media-image
// 访客把小红书 / 抖音公开分享链接解析成图片列表，并通过同源代理下载到本机。
// 只允许白名单公开域名，拒绝内网地址；不保存任何图片或链接。

const PAGE_HOSTS = ['xiaohongshu.com', 'xhslink.com', 'douyin.com', 'iesdouyin.com'];
const IMAGE_HOSTS = ['xhscdn.com', 'douyinpic.com', 'byteimg.com', 'bytedance.com', 'ibytedtos.com'];
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
function hostAllowed(host, list) {
  const h = String(host || '').toLowerCase();
  return list.some(domain => h === domain || h.endsWith('.' + domain));
}
function parseUrl(raw) {
  try { return new URL(String(raw || '').trim()); } catch (e) { return null; }
}
function decodeHtml(s) {
  return String(s || '').replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
}
function uniqueImages(list) {
  const out = [];
  const seen = new Set();
  (list || []).forEach(item => {
    const raw = typeof item === 'string' ? item : (item && (item.url_default || item.urlDefault || item.url || item.src)) || '';
    const url = decodeHtml(raw).replace(/^http:/i, 'https:');
    const u = parseUrl(url);
    if (!u || u.protocol !== 'https:' || !hostAllowed(u.hostname, IMAGE_HOSTS)) return;
    const clean = u.href;
    if (seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  });
  return out.slice(0, 20);
}
function parseXhs(html) {
  const m = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})<\/script>/);
  if (!m) return null;
  try {
    const data = JSON.parse(m[1].replace(/\bundefined\b/g, 'null'));
    const noteNode = (data.noteData && data.noteData.data) || {};
    const note = noteNode.noteData || noteNode.note || {};
    const list = [];
    (note.imageList || []).forEach(img => {
      if (!img) return;
      if (img.urlDefault || img.url) list.push(img.urlDefault || img.url);
      (img.infoList || []).forEach(info => { if (info && info.url) list.push(info.url); });
    });
    if (!list.length && note.cover) list.push(note.cover.urlDefault || note.cover.url);
    if (!list.length) return null;
    return { title: String(note.title || note.desc || '').slice(0, 80), images: uniqueImages(list) };
  } catch (e) { return null; }
}
function parseDouyin(html) {
  const text = decodeHtml(html);
  const list = [];
  // note/图文：image_post_info.images[].display_image.url_list / owner_watermark_image
  const imagePost = text.match(/"image_post_info"\s*:\s*\{[\s\S]*?"images"\s*:\s*(\[[\s\S]*?\])\s*[,}]/);
  if (imagePost) {
    const urls = imagePost[1].match(/https:\/\/[^"\\\s]+/g) || [];
    urls.forEach(u => list.push(u));
  }
  // 兜底：页面内出现的公开图片 CDN 地址
  if (!list.length) {
    const urls = text.match(/https:\/\/[^"\\\s]+/g) || [];
    urls.forEach(u => { if (hostAllowed(parseUrl(u)?.hostname, IMAGE_HOSTS)) list.push(u); });
  }
  const titleMatch = text.match(/"desc"\s*:\s*"([^"]{1,120})"/);
  const images = uniqueImages(list);
  if (!images.length) return null;
  return { title: titleMatch ? titleMatch[1].slice(0, 80) : '', images };
}
export async function onRequest(context) {
  const { request } = context;
  if (request.method !== 'GET') return json({ ok: false, error: '只支持 GET' }, 405);
  const url = new URL(request.url);
  const imgParam = url.searchParams.get('img');
  try {
    if (imgParam) {
      const imgUrl = parseUrl(imgParam);
      if (!imgUrl || imgUrl.protocol !== 'https:' || !hostAllowed(imgUrl.hostname, IMAGE_HOSTS)) {
        return json({ ok: false, error: '图片地址不在允许的公开图床域名内' }, 400);
      }
      const res = await fetch(imgUrl.href, {
        headers: { 'User-Agent': UA, 'Referer': 'https://www.xiaohongshu.com/' },
        redirect: 'follow',
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) return json({ ok: false, error: `图片下载失败（HTTP ${res.status}）` }, 502);
      const type = String(res.headers.get('content-type') || '').toLowerCase();
      if (!type.startsWith('image/')) return json({ ok: false, error: '返回内容不是图片' }, 502);
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 20 * 1024 * 1024) return json({ ok: false, error: '图片超过 20MB 限制' }, 413);
      return new Response(buf, {
        headers: {
          'Content-Type': type,
          'Cache-Control': 'private, max-age=300',
          'Content-Disposition': 'inline'
        }
      });
    }
    const target = parseUrl(url.searchParams.get('url'));
    if (!target || target.protocol !== 'https:' || !hostAllowed(target.hostname, PAGE_HOSTS)) {
      return json({ ok: false, error: '只支持小红书或抖音的公开分享链接' }, 400);
    }
    const res = await fetch(target.href, {
      headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml' },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) return json({ ok: false, error: `打开分享页失败（HTTP ${res.status}）` }, 502);
    const html = await res.text();
    const isXhs = hostAllowed(new URL(res.url || target.href).hostname, ['xiaohongshu.com', 'xhslink.com']) || /__INITIAL_STATE__/.test(html);
    const parsed = isXhs ? parseXhs(html) : parseDouyin(html);
    if (!parsed) {
      return json({ ok: false, error: isXhs ? '没在小红书公开页里读到图片（可能需要登录、链接失效，或这条没有图片）' : '没在抖音公开页里读到图片（可能需要登录、链接失效，或这条是视频）' }, 422);
    }
    return json({ ok: true, platform: isXhs ? 'xiaohongshu' : 'douyin', title: parsed.title, count: parsed.images.length, images: parsed.images });
  } catch (e) {
    const msg = String((e && e.message) || e || '解析失败');
    return json({ ok: false, error: `解析失败：${msg}` }, 500);
  }
}
