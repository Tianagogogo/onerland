// Cloudflare Pages Function: /api/chant-audio
// 公开只读：按「ONER + 歌名」搜索网易云单曲，供应援词详情页自动内嵌播放器。
// 不代理音频、不下载音频，只返回网易云单曲 ID 与官方外链播放器所需信息。

const SEARCH_TIMEOUT_MS = 4000;
const BAD_TITLE_RE = /(伴奏|纯音乐|instrumental|karaoke|off\s*vocal|翻唱|cover|remix|dj\s*版|铃声)/i;

function json(data, status = 200, cache = 'no-store') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
    },
  });
}

function normalizeTitle(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s\-_·・.,，。!！?？'"“”‘’/\\|]+/g, '');
}

function pickBestNeteaseSong(songs, wantedTitle) {
  const wanted = normalizeTitle(wantedTitle);
  if (!wanted) return null;
  let best = null;
  let bestScore = -Infinity;
  (Array.isArray(songs) ? songs : []).forEach(song => {
    const name = String(song && song.name || '').trim();
    if (!name || BAD_TITLE_RE.test(name)) return;
    const normalizedName = normalizeTitle(name);
    if (!normalizedName) return;
    const artistList = (song.ar || song.artists || [])
      .map(artist => String(artist && artist.name || '').trim())
      .filter(Boolean);
    const artists = artistList.join(' / ');
    const artistMatch = /ONER/i.test(artists);
    const strongTitle = normalizedName === wanted ||
      normalizedName.startsWith(wanted) ||
      normalizedName.includes(wanted);
    const partialTitle = artistMatch && wanted.includes(normalizedName) && normalizedName.length >= 2;
    if (!strongTitle && !partialTitle) return;
    let score = 0;
    if (normalizedName === wanted) score += 1200;
    else if (normalizedName.startsWith(wanted)) score += 780;
    else if (normalizedName.includes(wanted)) score += 620;
    else if (wanted.includes(normalizedName)) score += 380;
    if (artistMatch) score += 600;
    if (/ONER/i.test(name)) score += 120;
    if (/live|现场/i.test(name)) score -= 25;
    if (score > bestScore) {
      bestScore = score;
      best = { song, name, artists, score };
    }
  });
  return bestScore > 0 ? best : null;
}

async function fetchNetease(provider, title, signal) {
  const keyword = `ONER ${title}`;
  const url = provider === 'search'
    ? `https://music.163.com/api/search/get?s=${encodeURIComponent(keyword)}&type=1&offset=0&limit=8`
    : `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(keyword)}&type=1&offset=0&limit=8`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36',
      'Referer': 'https://music.163.com/',
    },
    signal,
  });
  if (!res.ok) throw new Error(`netease ${res.status}`);
  const data = await res.json();
  const songs = data && data.result && Array.isArray(data.result.songs) ? data.result.songs : [];
  return pickBestNeteaseSong(songs, title);
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);

  const url = new URL(request.url);
  const title = String(url.searchParams.get('title') || '').trim().slice(0, 80);
  const provider = url.searchParams.get('provider') === 'search' ? 'search' : 'cloudsearch';
  if (!title) return json({ error: 'missing title' }, 400);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  let picked = null;
  try {
    picked = await fetchNetease(provider, title, controller.signal);
  } catch (e) {
    picked = null;
  } finally {
    clearTimeout(timer);
  }
  if (!picked) {
    return json({ error: '没有找到匹配单曲' }, 404);
  }

  const id = String(picked.song.id || '');
  if (!id) return json({ error: '搜索结果缺少单曲 ID' }, 502);
  return json({
    ok: true,
    data: {
      id,
      title: picked.name,
      artists: picked.artists,
      url: `https://music.163.com/#/song?id=${encodeURIComponent(id)}`,
    },
  }, 200, 'public, max-age=86400, s-maxage=604800');
}
