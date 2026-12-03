// Cloudflare Pages Function: /api/bili-proxy
// 公开只读代理：解决浏览器直接请求 B 站收藏夹/合集接口的 CORS 限制。
// 仅允许公开收藏夹与合集，不携带任何账号 Cookie。

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(data, status = 200, cache = 'no-store') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
      ...CORS_HEADERS,
    },
  });
}

function jsonText(text, status = 200, cache = 'no-store') {
  return new Response(text, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
      ...CORS_HEADERS,
    },
  });
}

function digits(value) {
  const text = String(value || '').trim();
  return /^\d+$/.test(text) ? text : '';
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

// 单条视频解析：支持 b23.tv / bili2233.cn 短链与完整视频链接，返回 BV 号（标题能抓到就一并返回）
const VIDEO_HOSTS = new Set(['b23.tv', 'bili2233.cn', 'www.bilibili.com', 'bilibili.com', 'm.bilibili.com']);
const VIDEO_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function decodeEntities(text) {
  return String(text || '')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n) || 0));
}

async function resolveVideo(rawUrl) {
  let target;
  try { target = new URL(rawUrl); } catch (e) { return json({ code: -400, message: '链接格式无效' }, 400); }
  if (!/^https?:$/.test(target.protocol) || !VIDEO_HOSTS.has(String(target.hostname || '').toLowerCase())) {
    return json({ code: -403, message: '仅支持 B 站视频链接' }, 403);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(target.toString(), {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': VIDEO_UA,
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
    });
    const finalUrl = res.url || target.toString();
    let html = '';
    try { html = await res.text(); } catch (e) { html = ''; }
    const bvidMatch = finalUrl.match(/BV[0-9A-Za-z]{10}/) || html.match(/BV[0-9A-Za-z]{10}/);
    if (!bvidMatch) return json({ code: -404, message: '未能从链接识别 BV 号' }, 404);
    let title = '';
    const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
    const pageTitle = html.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i);
    const candidate = decodeEntities((og && og[1]) || (pageTitle && pageTitle[1]) || '').trim();
    if (candidate && !/出错|访问异常|404|403/.test(candidate)) {
      title = candidate.replace(/[_\-—\s]*哔哩哔哩.*$/i, '').trim();
    }
    const dateMatch = html.match(/itemprop=["']uploadDate["'][^>]*content=["']([^"']+)/i)
      || html.match(/"pubdate"\s*:\s*(\d{9,11})/);
    let date = '';
    if (dateMatch) {
      const raw = String(dateMatch[1]);
      const d = /^\d+$/.test(raw) ? new Date(Number(raw) * 1000) : new Date(raw);
      if (!Number.isNaN(d.getTime())) {
        date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
    }
    return json({ code: 0, data: { bvid: bvidMatch[0], title, episode_date: date, final_url: finalUrl } }, 200, 'public, max-age=300');
  } catch (e) {
    return json({ code: -504, message: '短链解析超时或失败' }, 504);
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const videoUrl = String(url.searchParams.get('url') || '').trim();
  if (videoUrl) return resolveVideo(videoUrl);
  const fid = digits(url.searchParams.get('fid') || url.searchParams.get('media_id'));
  const mid = digits(url.searchParams.get('mid'));
  const seasonId = digits(url.searchParams.get('season_id') || url.searchParams.get('sid'));
  const pn = Math.max(1, Number(digits(url.searchParams.get('pn')) || 1) || 1);

  let target = '';
  if (fid) {
    target = `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(fid)}&pn=${pn}&ps=20&platform=web`;
  } else if (mid && seasonId) {
    target = `https://api.bilibili.com/x/polymer/web-space/seasons_archives_list?mid=${encodeURIComponent(mid)}&season_id=${encodeURIComponent(seasonId)}&page_num=${pn}&page_size=100`;
  } else {
    return json({ code: -400, message: '需要 fid，或 mid + season_id' }, 400);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(target, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36',
        'Referer': 'https://space.bilibili.com/',
        'Accept': 'application/json',
      },
    });
    const text = await res.text();
    if (!res.ok) return json({ code: -502, message: `B站接口 HTTP ${res.status}`, detail: text.slice(0, 300) }, 502);
    return jsonText(text, 200, 'public, max-age=60, s-maxage=120');
  } catch (e) {
    return json({ code: -504, message: 'B站接口请求超时或失败' }, 504);
  } finally {
    clearTimeout(timer);
  }
}
