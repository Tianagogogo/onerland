/* 核心演出海报本地化映射：优先走站内静态资源，规避图床防盗链与外链抖动 */
window.POSTER_LOCAL_MAP = {
  // 2026 夏日八周年游园会：记录 131 的 posterUrl 为空，实际文件按结束日期 08-30 归档
  "131": "assets/posters/posters/shows/2026-08-30/oner-8th-2026.jpg",
  // 《ONER同名实体专辑》签售会北京站（记录 286）：官方公告原图顶部裁切，来源 https://weibo.com/6524267181/Rh20Ys6Ys
  "286": "assets/posters/286-signing-20260907.jpg",
  // 第九届太湖湾（记录 136）：文件名实际归档在 2024-10-04，勿按演出年份改成不存在的 2026 目录
  "136": "https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2024-10-04/1796092542055-mtmrzn.jpg",
  // 第十二届太湖湾（记录 137）：演出 2026-05-02，海报文件归档在 2024-05-02
  "137": "https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2024-05-02/1796092543489-mqwlk1.jpg",
  // 恶浪狂欢季杭州站（记录 120）原记录无海报，绑定同系列天津站主海报
  "120": "https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2020-10-06/1796049101054-az31w1.jpg",
  // 「极尽声色」北京站 12-05 / 12-06：记录重建后曾丢失海报路径，固定回官方存储图
  "132": "https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-05/1796056627428-bfsydz.jpg",
  "133": "https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-06/1796056630671-ugmz6i.jpg",
  // 「极尽声色」青岛站（记录 269/270）：R2 新海报已同步站内 WebP，列表缩略图与灯箱均优先本地
  "269": "assets/posters/269.webp",
  "270": "assets/posters/270.webp",
  "32": "assets/posters/32.jpg",
  "33": "assets/posters/33.jpg",
  "35": "assets/posters/35.jpg",
  "46": "assets/posters/46.jpg",
  "47": "assets/posters/47.jpg",
  "48": "assets/posters/48.jpg",
  "49": "assets/posters/49.jpg",
  "50": "assets/posters/50.jpg",
  "51": "assets/posters/51.jpg",
  "52": "assets/posters/52.jpg",
  "53": "assets/posters/53.jpg",
  "55": "assets/posters/55.jpg",
  "57": "assets/posters/57.jpg",
  "58": "assets/posters/58.jpg",
  "60": "assets/posters/60.jpg",
  "61": "assets/posters/61.jpg",
  "62": "assets/posters/62.jpg",
  "63": "assets/posters/63.jpg",
  "64": "assets/posters/64.jpg",
  "65": "assets/posters/65.jpg",
  "66": "assets/posters/66.jpg",
  "67": "assets/posters/67.jpg",
  "68": "assets/posters/68.jpg",
  "72": "assets/posters/72.jpg"
};

/* 海报出站迁移：云端 Storage 公网地址 → 站内静态资源（Cloudflare Pages 不计流量）
   路径结构完全保留：storage/v1/object/public/<bucket>/<path> → /assets/posters/<bucket>/<path>
   未命中的地址原样返回，缺失文件由 handlePosterImageError 回退 data-remote-src */
window.POSTER_LOCAL_BASE = '/assets/posters/';
window.localizePosterUrl = function localizePosterUrl(url) {
  const s = String(url == null ? '' : url).trim();
  if (!s || /^data:/i.test(s) || /^assets\//i.test(s) || s.indexOf('/assets/posters/') === 0) return s;
  // 线上数据走 /sb 同源反代后，地址已变成 /sb/storage/...，必须一并识别，否则本地镜像全部失效
  const m = s.match(/^(?:https?:\/\/[a-z0-9]+\.supabase\.co|\/sb)?\/storage\/v1\/object\/public\/([^?#\s]+)$/i);
  if (!m) return s;
  return window.POSTER_LOCAL_BASE + m[1];
};
