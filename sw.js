const CACHE_NAME = 'onerland-pwa-v1056';
const IMAGE_CACHE_NAME = 'onerland-images-v3';
const STATIC_ASSETS = [
  './',
  './index.html',
  './tour_data.json',
  './data/shows-fallback.json',
  './css/theme.css',
  './css/design-tokens.css',
  './css/shows-v2.css',
  './css/show-demand.css',
  './css/out-wall.css',
  './css/mini-phone.css',
  './js/config.js',
  './js/net-guard.js',
  './js/kill-switch.js',
  './js/vendor/tailwind.js',
  './js/ocr-loader.js',
  './js/store.js',
  './js/weather.js',
  './js/home-ui.js',
  './js/shows-v2.js',
  './js/shows-ui.js',
  './js/works-ui.js',
  './js/parser.js',
  './js/footprint-ui.js',
  './js/photo-album.js',
  './js/ticket-wallet.js',
  './js/ticket-wallet-sync.js',
  './js/admin-ui.js',
  './js/auth-ui.js',
  './js/travel-helper.js',
  './js/fandom-sync.js',
  './js/feedback-ui.js',
  './js/show-demand.js',
  './js/out-wall.js',
  './js/quick-nav.js',
  './js/vendor/lunar.min.js',
  './js/site-notice.js',
  './js/ticket-seat-ui.js',
  './js/china-map-data.js',
  './js/chant-ui.js',
  './js/led-banner.js',
  './js/install-hint.js',
  './js/onboarding-ui.js',
  './js/tool-mode.js',
  './js/pure-tools.js',
  './assets/vendor/jszip.min.js',
  './assets/vendor/exifr-lite.umd.js',
  './assets/vendor/heic2any.min.js',
  './assets/vendor/mp4-muxer.js',
  './assets/vendor/face-api.js',
  './assets/vendor/face-api-model/tiny_face_detector_model-weights_manifest.json',
  './assets/vendor/face-api-model/tiny_face_detector_model.bin',
  './js/exif-writer.js',
  './js/color-engine.js',
  './js/photo-studio.js',
  './css/photo-studio.css',
  './js/image-tools.js',
  './js/media-tools.js',
  './js/site-domain.js',
  './js/admin-beta-common.js',
  './js/admin-beta-migrate.js',
  './js/almanac-ui.js',
  './js/oracle-ui.js',
  './js/woodfish-ui.js',
  './js/collection-ui.js',
  './js/pull-refresh.js',
  './js/mini-phone.js',
  './js/official-accounts.js',
  './js/media-archive.js',
  './manifest.json',
  './assets/icons/favicon.svg?v=20261228_1535',
  './assets/logo/onerland-logo-lockup-light.svg?v=20261228_1535'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// 允许页面主动触发新 SW 接管
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        // 自毁旧版本静态缓存，图片缓存保留（CacheFirst 策略）
        keys.filter(k => k !== CACHE_NAME && k !== IMAGE_CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then(clients => clients.forEach(c => c.postMessage({ type: 'SW_UPDATED', cache: CACHE_NAME })))
  );
});

const IMAGE_PATTERN = /\.(png|jpe?g|webp|gif|avif|svg)(\?.*)?$/i;
// Supabase Storage 图片链接（含签名参数）也走图片缓存
const SUPABASE_IMAGE_PATTERN = /\/storage\/v1\/object\//i;

function isImageRequest(request) {
  if (request.destination === 'image') return true;
  try {
    const url = new URL(request.url);
    if (SUPABASE_IMAGE_PATTERN.test(url.pathname)) return true;
    return IMAGE_PATTERN.test(url.pathname);
  } catch (e) {
    return false;
  }
}

// 图片：CacheFirst，首次入缓存后毫秒级直出，不再重复走网络
// 跨域图片（Supabase Storage）不接管：<img> 缓存的是 opaque 响应，
// 一旦被页面的 fetch(mode:'cors') 命中会直接抛 "Failed to fetch"；
// 这些图靠自身 immutable 头缓存已足够。
function handleImageRequest(request) {
  try {
    if (new URL(request.url).origin !== self.location.origin) return fetch(request);
  } catch (e) { /* 继续走缓存逻辑 */ }
  return caches.open(IMAGE_CACHE_NAME).then(cache =>
    cache.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(resp => {
        if (resp && (resp.ok || resp.type === 'opaque')) {
          cache.put(request, resp.clone()).catch(() => {});
        }
        return resp;
      }).catch(() => Response.error());
    })
  );
}

// 代码资源（HTML/JS/CSS/JSON）：Network-First，优先拿最新版本，断网时才回退缓存
const CODE_PATTERN = /\.(html?|js|css|json|webmanifest)(\?.*)?$/i;

function isCodeAssetRequest(request) {
  try {
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return false;
    if (request.mode === 'navigate') return true;
    return CODE_PATTERN.test(url.pathname);
  } catch (e) {
    return false;
  }
}

// 页面导航：先用缓存秒开，再后台静默更新（下次启动即最新）
// 移动端冷启动最贵的就是这一趟网络往返，缓存优先能把开屏时间压到最低。
function handleNavigation(request) {
  // 子页面（如 /tree/ 圣诞树）不能拿首页缓存顶替：普通网络优先，断网才回退该页自己的缓存
  let path = '/';
  try { path = new URL(request.url).pathname; } catch (e) { /* 解析失败按首页处理 */ }
  if (path !== '/' && path !== '/index.html') {
    return fetch(request, { cache: 'no-store' })
      .then(resp => {
        if (resp && resp.ok) caches.open(CACHE_NAME).then(c => c.put(request, resp.clone())).catch(() => {});
        return resp;
      })
      .catch(() => caches.match(request).then(c => c || fetch(request)));
  }
  // 站点根路径是 /（Cloudflare 会把 /index.html 308 到 /），两个键都认
  const KEYS = ['./', './index.html'];
  const put = (cache, resp) => { if (resp && resp.ok) KEYS.forEach(k => cache.put(k, resp.clone()).catch(() => {})); };
  return caches.open(CACHE_NAME).then(cache =>
    cache.match(KEYS[0]).then(hit => hit || cache.match(KEYS[1])).then(cached => {
      const refresh = fetch(request, { cache: 'no-store' })
        .then(resp => { put(cache, resp); });
      if (cached) {
        refresh.catch(() => {});
        return cached;
      }
      return fetch(request, { cache: 'no-store' })
        .then(resp => { put(cache, resp); return resp; })
        .catch(() => cache.match(KEYS[0]).then(c => c || cache.match(KEYS[1])).then(c => c ||
          new Response('网络不可用，请稍后重试', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })));
    })
  );
}

// 代码资源（js/css）：缓存优先 + 后台静默更新
// 这些文件都带 ?v= 版本号，缓存命中即可秒开；网络只在后台刷新，不阻塞首屏。
function handleCachedAsset(request) {
  return caches.open(CACHE_NAME).then(cache =>
    cache.match(request).then(cached => {
      const refresh = fetch(request, { cache: 'no-store' })
        .then(resp => { if (resp && resp.ok) cache.put(request, resp.clone()).catch(() => {}); })
        .catch(() => {});
      if (cached) { refresh.catch(() => {}); return cached; }
      return refresh.then(() => cache.match(request)).then(c => c || fetch(request));
    })
  ).catch(() => fetch(request));
}

// 数据文件（json）：缓存优先立即返回，网络在后台刷新（下次启动即最新）
// 手机弱网时网络优先会一直转圈，缓存优先保证进页面就有内容。
function handleDataRequest(request) {
  return caches.open(CACHE_NAME).then(cache =>
    cache.match(request).then(cached => {
      const refresh = fetch(request, { cache: 'no-store' })
        .then(resp => { if (resp && resp.ok) cache.put(request, resp.clone()).catch(() => {}); })
        .catch(() => {});
      if (cached) { refresh.catch(() => {}); return cached; }
      return fetch(request, { cache: 'no-store' })
        .then(resp => { if (resp && resp.ok) cache.put(request, resp.clone()).catch(() => {}); return resp; })
        .catch(() => new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
    })
  ).catch(() => fetch(request));
}

function handleCodeRequest(request) {
  if (request.mode === 'navigate') return handleNavigation(request);
  const path = (() => { try { return new URL(request.url).pathname; } catch (e) { return ''; } })();
  if (/\.json$/i.test(path)) return handleDataRequest(request);
  return handleCachedAsset(request);
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  try { routeFetch(event); } catch (e) { /* 异常时保持默认网络行为，避免 ERR_FAILED */ }
});

function routeFetch(event) {
  // /sb 是 Supabase 同源反代：缓存由边缘节点负责，Service Worker 不参与，避免大 JSON 被整份写入 Cache Storage
  try {
    if (new URL(event.request.url).pathname.indexOf('/sb/') === 0) return;
  } catch (e) { /* ignore */ }
  if (isImageRequest(event.request)) {
    event.respondWith(handleImageRequest(event.request));
    return;
  }
  if (isCodeAssetRequest(event.request)) {
    event.respondWith(handleCodeRequest(event.request));
    return;
  }
  // 其它同源静态资源（字体等）：Network-First，失败回退缓存。
  // Supabase REST 等跨域 API 不进入 Cache Storage，避免大字段响应被整份复制后阻塞解析。
  try {
    if (new URL(event.request.url).origin !== self.location.origin) return;
  } catch (e) {
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then(resp => {
        if (resp && resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone)).catch(() => {});
        }
        return resp;
      })
      .catch(() => caches.match(event.request))
  );
}
