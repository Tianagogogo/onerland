/* ================= Wave-2B 影像与音视频工具（纯本地 / 重库全部按需懒加载） =================
 * 零 Supabase 请求；heic2any / jsPDF / ffmpeg.wasm / gif.js 仅在用户点击对应操作时加载。
 * 图片导出统一走 window.openLocalImagePreview（长按保存 + 下载按钮）。
 */
(function () {
  'use strict';

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $all = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  function toast(msg) { if (typeof showToast === 'function') showToast(msg); else window.alert(msg); }
  function tick() { return new Promise(r => setTimeout(r, 0)); }
  function localNote() { return '<div class="it-local-note">仅在本机处理，不上传</div>'; }
  function preview(url, opts) {
    if (typeof window.openLocalImagePreview === 'function') window.openLocalImagePreview(url, opts || {});
    else { window.open(url, '_blank'); toast('请长按/右键保存'); }
  }
  function fmtBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return Math.max(1, Math.round(n)) + ' B';
  }
  function safeName(name) { return String(name || 'file').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 48); }
  function loadImageBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }
  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => { if (blob) resolve(blob); else reject(new Error('图片导出失败')); }, type, quality);
    });
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath(); ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function drawCover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih || w <= 0 || h <= 0) return;
    const ir = iw / ih, tr = w / h;
    let sx = 0, sy = 0, sw = iw, sh = ih;
    if (ir > tr) { sw = ih * tr; sx = (iw - sw) / 2; }
    else { sh = iw / tr; sy = (ih - sh) / 2; }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  function rangeRow(id, label, min, max, value, unit) {
    return `<label class="it-range" for="${id}"><span class="it-range-label"><span>${esc(label)}</span><output id="${id}-out">${esc(value)}${esc(unit || '')}</output></span><input type="range" id="${id}" min="${min}" max="${max}" value="${value}" /></label>`;
  }
  function bindRange(body, id, unit) {
    const input = $('#' + id, body), out = $('#' + id + '-out', body);
    if (!input) return;
    input.addEventListener('input', () => { if (out) out.textContent = input.value + (unit || ''); });
  }
  function loadScript(src, globalName) {
    if (window.ONER_LIB && ONER_LIB.loadScriptFallback) return ONER_LIB.loadScriptFallback([src], globalName);
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve(globalName ? window[globalName] : true);
      s.onerror = () => { s.remove(); reject(new Error('工具没准备好，请检查网络后重试')); };
      document.head.appendChild(s);
    });
  }
  function ensureVendorLoader() {
    if (window.ONER_LIB) return Promise.resolve(window.ONER_LIB);
    return loadScript('./js/vendor-loader.js').then(() => window.ONER_LIB);
  }
  function loadVendorLib(name, ver, file, globalName, localUrl) {
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    return ensureVendorLoader().then(lib => {
      const urls = lib.buildUrls(name, ver, file);
      if (localUrl) urls.unshift(localUrl);
      return lib.loadScriptFallback(urls, globalName);
    });
  }
  let jszipPromise = null;
  function loadJSZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (jszipPromise) return jszipPromise;
    jszipPromise = loadVendorLib('jszip', '3.10.1', 'dist/jszip.min.js', 'JSZip').catch(e => { jszipPromise = null; throw e; });
    return jszipPromise;
  }
  let heicPromise = null;
  function ensureHeic2Any() {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    if (heicPromise) return heicPromise;
    heicPromise = loadVendorLib('heic2any', '0.0.4', 'dist/heic2any.min.js', 'heic2any', './assets/vendor/heic2any.min.js').catch(e => { heicPromise = null; throw e; });
    return heicPromise;
  }
  let jspdfPromise = null;
  function ensureJsPDF() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    if (jspdfPromise) return jspdfPromise;
    jspdfPromise = loadVendorLib('jspdf', '2.5.2', 'dist/jspdf.umd.min.js', 'jspdf')
      .then(obj => { if (obj && obj.jsPDF) return obj.jsPDF; if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF; throw new Error('PDF 工具没准备好，请重试'); })
      .catch(e => { jspdfPromise = null; throw e; });
    return jspdfPromise;
  }
  let gifLib = null;
  async function ensureGif() {
    if (gifLib) return gifLib;
    await loadVendorLib('gif.js', '0.2.0', 'dist/gif.js', 'GIF');
    if (!window.GIF) throw new Error('GIF 工具没准备好，请检查网络后重试');
    let code = '';
    if (window.ONER_LIB && ONER_LIB.fetchFirst) {
      const urls = ONER_LIB.buildUrls('gif.js', '0.2.0', 'dist/gif.worker.js');
      const r = await ONER_LIB.fetchFirst(urls, 'text');
      code = r.data;
    } else {
      const res = await fetch('https://cdn.jsdelivr.net/npm/gif.js@0.2.0/dist/gif.worker.js');
      if (!res.ok) throw new Error('GIF 工具没准备好，请检查网络后重试');
      code = await res.text();
    }
    const workerUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
    gifLib = { GIF: window.GIF, workerUrl };
    return gifLib;
  }

  // ---------- 轻量人脸检测（同源 fancam chunks 为分段编码，不兼容直接脚本加载；这里多源镜像回退，仅找框不做 128 维识别） ----------
  const FACE_MODEL_BASES = [
    './assets/vendor/face-api-model',
    'https://registry.npmmirror.com/@vladmandic/face-api/1.7.15/files/model',
    'https://unpkg.zhimg.com/@vladmandic/face-api@1.7.15/model',
    'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model'
  ];
  let censorFaceApiPromise = null;
  function ensureCensorFaceApi(onProgress) {
    const ready = () => window.faceapi && window.faceapi.nets && window.faceapi.nets.tinyFaceDetector && window.faceapi.nets.tinyFaceDetector.isLoaded;
    if (ready()) return Promise.resolve(window.faceapi);
    if (censorFaceApiPromise) return censorFaceApiPromise;
    censorFaceApiPromise = (async () => {
      if (onProgress) onProgress('正在准备人脸识别工具（首次会稍等几秒）…');
      await loadVendorLib('@vladmandic/face-api', '1.7.15', 'dist/face-api.js', 'faceapi', './assets/vendor/face-api.js');
      const api = window.faceapi;
      if (!api || !api.nets || !api.nets.tinyFaceDetector) throw new Error('人脸识别工具没准备好，请重试');
      if (onProgress) onProgress('正在识别人脸…');
      let modelErr = null;
      for (const base of FACE_MODEL_BASES) {
        try { await api.nets.tinyFaceDetector.loadFromUri(base); modelErr = null; break; }
        catch (e) { modelErr = e; }
      }
      if (modelErr) throw modelErr;
      try {
        if (api.tf && api.tf.setBackend) {
          await api.tf.setBackend('webgl').catch(() => api.tf.setBackend('cpu'));
          await api.tf.ready();
        }
      } catch (e) { /* 使用默认后端 */ }
      return api;
    })().catch(err => { censorFaceApiPromise = null; throw err; });
    return censorFaceApiPromise;
  }

  // ---------- 证件照换底人像分割工具 ----------
  const SELFIE_BASES = [
    'https://registry.npmmirror.com/@mediapipe/selfie_segmentation/0.1.1675465747/files/',
    'https://unpkg.zhimg.com/@mediapipe/selfie_segmentation@0.1.1675465747/',
    'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/'
  ];
  let selfieBase = SELFIE_BASES[0];
  let selfieSegLibPromise = null;
  function ensureSelfieSegLib(onProgress) {
    if (window.SelfieSegmentation) return Promise.resolve(window.SelfieSegmentation);
    if (selfieSegLibPromise) return selfieSegLibPromise;
    if (onProgress) onProgress('正在准备人像换底工具（首次会稍等几秒）…');
    let chain = Promise.reject(new Error('init'));
    SELFIE_BASES.forEach(base => {
      chain = chain.catch(() => (window.ONER_LIB
        ? ONER_LIB.loadScriptFallback([base + 'selfie_segmentation.js'], 'SelfieSegmentation')
        : loadScript(base + 'selfie_segmentation.js', 'SelfieSegmentation')
      ).then(lib => { selfieBase = base; return lib; }));
    });
    selfieSegLibPromise = chain
      .then(lib => { if (!lib) throw new Error('人像换底工具没准备好'); return lib; })
      .catch(err => { selfieSegLibPromise = null; throw new Error('人像换底工具没准备好，请检查网络后重试'); });
    return selfieSegLibPromise;
  }

  // ---------- 视频处理工具懒加载（国内镜像优先 + 海外回退；25MB+ 大文件按需下载并缓存到 IndexedDB） ----------
  const FFMPEG_ESM_BASES = [
    'https://registry.npmmirror.com/@ffmpeg/ffmpeg/0.12.15/files/dist/esm/',
    'https://unpkg.zhimg.com/@ffmpeg/ffmpeg@0.12.15/dist/esm/',
    'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/'
  ];
  const CORE_ESM_BASES = [
    'https://registry.npmmirror.com/@ffmpeg/core/0.12.10/files/dist/esm/',
    'https://unpkg.zhimg.com/@ffmpeg/core@0.12.10/dist/esm/',
    'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/'
  ];
  // 固定版本资产清单（size 为实际字节数，用于首次下载真实百分比；任意镜像文件内容一致）
  const FFMPEG_ASSET_VERSION = 'ffmpeg-0.12.15_core-0.12.10';
  const FFMPEG_ASSETS = [
    { path: 'utils.js', group: 'esm', size: 138 },
    { path: 'const.js', group: 'esm', size: 1016 },
    { path: 'errors.js', group: 'esm', size: 332 },
    { path: 'types.js', group: 'esm', size: 295 },
    { path: 'worker.js', group: 'esm', size: 5085 },
    { path: 'index.js', group: 'esm', size: 58 },
    { path: 'classes.js', group: 'esm', size: 9747 },
    { path: 'ffmpeg-core.js', group: 'core', size: 111804 },
    { path: 'ffmpeg-core.wasm', group: 'core', size: 32232419 }
  ];
  const FFMPEG_ASSET_TOTAL = FFMPEG_ASSETS.reduce((n, a) => n + a.size, 0);
  const MEDIA_CACHE_DB = 'onerland_media_tools_v1';
  const MEDIA_CACHE_STORE = 'assets';
  let mediaCacheDbPromise = null;
  function openMediaCacheDb() {
    if (mediaCacheDbPromise) return mediaCacheDbPromise;
    mediaCacheDbPromise = new Promise(resolve => {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      try {
        const req = indexedDB.open(MEDIA_CACHE_DB, 1);
        req.onupgradeneeded = () => {
          try {
            if (!req.result.objectStoreNames.contains(MEDIA_CACHE_STORE)) req.result.createObjectStore(MEDIA_CACHE_STORE);
          } catch (e) {}
        };
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return mediaCacheDbPromise;
  }
  function mediaCacheGet(key) {
    return openMediaCacheDb().then(db => new Promise(resolve => {
      if (!db) { resolve(null); return; }
      try {
        const tx = db.transaction(MEDIA_CACHE_STORE, 'readonly');
        const req = tx.objectStore(MEDIA_CACHE_STORE).get(key);
        req.onsuccess = () => resolve(req.result && req.result.byteLength ? req.result : null);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    })).catch(() => null);
  }
  function mediaCachePut(key, buf) {
    return openMediaCacheDb().then(db => new Promise(resolve => {
      if (!db || !buf) { resolve(false); return; }
      try {
        const tx = db.transaction(MEDIA_CACHE_STORE, 'readwrite');
        tx.objectStore(MEDIA_CACHE_STORE).put(buf, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch (e) { resolve(false); }
    })).catch(() => false);
  }
  async function fetchFFmpegAsset(url, onBytes) {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (!res.body || typeof res.body.getReader !== 'function') {
      const buf = await res.arrayBuffer();
      onBytes(buf.byteLength);
      return buf;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      const chunk = step.value;
      if (!chunk || !chunk.byteLength) continue;
      chunks.push(chunk);
      loaded += chunk.byteLength;
      onBytes(loaded);
    }
    const out = new Uint8Array(loaded);
    let offset = 0;
    for (const ch of chunks) { out.set(ch, offset); offset += ch.byteLength; }
    return out.buffer;
  }
  const ffmpegState = { instance: null, loaded: false, loading: null, onProgress: null, onLog: null };
  async function buildFFmpegBlobs(onProgress) {
    let lastErr = null;
    const loadedByPath = {};
    let cacheHits = 0;
    const emit = extra => {
      if (typeof onProgress !== 'function') return;
      let loaded = 0;
      FFMPEG_ASSETS.forEach(a => { loaded += Math.min(a.size, loadedByPath[a.path] || 0); });
      loaded = Math.min(FFMPEG_ASSET_TOTAL, loaded);
      const percent = Math.min(100, Math.round(loaded / FFMPEG_ASSET_TOTAL * 100));
      try { onProgress(Object.assign({ loaded, total: FFMPEG_ASSET_TOTAL, percent, cacheHits, allCached: cacheHits === FFMPEG_ASSETS.length }, extra || {})); } catch (e) {}
    };
    async function acquireAsset(asset, base) {
      const key = FFMPEG_ASSET_VERSION + ':' + asset.path;
      const cached = await mediaCacheGet(key);
      if (cached) {
        cacheHits += 1;
        loadedByPath[asset.path] = cached.byteLength;
        emit({ status: 'cache', file: asset.path, attempt: 0 });
        return cached;
      }
      let lastLocalErr = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        loadedByPath[asset.path] = 0;
        emit({ status: attempt > 1 ? 'retry' : 'download', file: asset.path, attempt });
        try {
          const buf = await fetchFFmpegAsset(base + asset.path, bytes => {
            loadedByPath[asset.path] = bytes;
            emit({ status: 'download', file: asset.path, attempt });
          });
          loadedByPath[asset.path] = buf.byteLength;
          emit({ status: 'download', file: asset.path, attempt });
          await mediaCachePut(key, buf);
          return buf;
        } catch (err) {
          lastLocalErr = err;
          loadedByPath[asset.path] = 0;
          if (attempt < 2) await new Promise(r => setTimeout(r, 500));
        }
      }
      throw lastLocalErr;
    }
    for (let i = 0; i < FFMPEG_ESM_BASES.length; i++) {
      const esmBase = FFMPEG_ESM_BASES[i];
      const coreBase = CORE_ESM_BASES[Math.min(i, CORE_ESM_BASES.length - 1)];
      try {
        const bufs = {};
        for (const asset of FFMPEG_ASSETS) {
          bufs[asset.path] = await acquireAsset(asset, asset.group === 'core' ? coreBase : esmBase);
        }
        const dec = new TextDecoder('utf-8');
        const src = p => dec.decode(new Uint8Array(bufs[p]));
        const makeURL = (data, mime) => URL.createObjectURL(new Blob([data], { type: mime }));
        const constURL = makeURL(src('const.js'), 'text/javascript');
        const errURL = makeURL(src('errors.js'), 'text/javascript');
        const utilsURL = makeURL(src('utils.js'), 'text/javascript');
        const typesURL = makeURL(src('types.js'), 'text/javascript');
        const classesSrc = src('classes.js')
          .replace(/["']\.\/const\.js["']/g, JSON.stringify(constURL))
          .replace(/["']\.\/utils\.js["']/g, JSON.stringify(utilsURL))
          .replace(/["']\.\/errors\.js["']/g, JSON.stringify(errURL));
        const classesURL = makeURL(classesSrc, 'text/javascript');
        const indexSrc = src('index.js')
          .replace(/["']\.\/classes\.js["']/g, JSON.stringify(classesURL))
          .replace(/["']\.\/types\.js["']/g, JSON.stringify(typesURL));
        const indexURL = makeURL(indexSrc, 'text/javascript');
        const workerSrc = src('worker.js')
          .replace(/["']\.\/const\.js["']/g, JSON.stringify(constURL))
          .replace(/["']\.\/errors\.js["']/g, JSON.stringify(errURL));
        const classWorkerURL = makeURL(workerSrc, 'text/javascript');
        const coreURL = makeURL(bufs['ffmpeg-core.js'], 'text/javascript');
        const wasmURL = makeURL(bufs['ffmpeg-core.wasm'], 'application/wasm');
        const mod = await import(/* webpackIgnore: true */ indexURL);
        if (!mod || !mod.FFmpeg) throw new Error('视频处理工具没准备好，请检查网络后重试');
        emit({ status: 'done', file: '', attempt: 0 });
        return { classWorkerURL, coreURL, wasmURL, mod };
      } catch (e) { lastErr = e; }
    }
    throw new Error('视频处理工具加载失败：国内网络若加载失败可稍后重试或检查网络' + (lastErr && lastErr.message ? '（' + lastErr.message + '）' : ''));
  }
  async function getFFmpeg(onLoadProgress) {
    if (ffmpegState.loaded && ffmpegState.instance) return ffmpegState.instance;
    if (ffmpegState.loading) return ffmpegState.loading;
    ffmpegState.loading = (async () => {
      const { classWorkerURL, coreURL, wasmURL, mod } = await buildFFmpegBlobs(onLoadProgress);
      const ff = new mod.FFmpeg();
      ff.on('progress', e => { if (typeof ffmpegState.onProgress === 'function') ffmpegState.onProgress(e); });
      ff.on('log', e => { if (typeof ffmpegState.onLog === 'function') ffmpegState.onLog(e); });
      await ff.load({ coreURL, wasmURL, classWorkerURL });
      ffmpegState.instance = ff; ffmpegState.loaded = true; ffmpegState.loading = null;
      return ff;
    })().catch(err => { ffmpegState.loading = null; throw err; });
    return ffmpegState.loading;
  }
  function resetFFmpeg() {
    try { if (ffmpegState.instance) ffmpegState.instance.terminate(); } catch (e) { /* ignore */ }
    ffmpegState.instance = null; ffmpegState.loaded = false; ffmpegState.loading = null;
    ffmpegState.onProgress = null; ffmpegState.onLog = null;
  }

  // ---------- 统一工具弹窗 ----------
  let modalEl = null, bodyEl = null, titleEl = null, currentCleanup = null;
  let modalScrollY = 0;
  function lockModalScroll(){
    if(document.body.classList.contains('it-modal-open')) return;
    modalScrollY = window.scrollY || 0;
    document.body.style.top = (-modalScrollY) + 'px'; document.body.style.width = '100%';
    document.body.classList.add('it-modal-open');
  }
  function unlockModalScroll(){
    if(!document.body.classList.contains('it-modal-open')) return;
    document.body.classList.remove('it-modal-open');
    document.body.style.top = ''; document.body.style.width = '';
    window.scrollTo(0, modalScrollY || 0);
  }
  function ensureModal() {
    if (modalEl) return;
    modalEl = document.createElement('div');
    modalEl.id = 'mt-modal';
    modalEl.className = 'pt-modal hidden';
    modalEl.innerHTML = `<div class="pt-shell chronicle-card mt-shell" role="dialog" aria-modal="true">
      <div class="pt-head"><span class="pt-title" id="mt-modal-title"></span><button type="button" class="pt-close" id="mt-modal-close" aria-label="关闭">✕</button></div>
      <div class="pt-body" id="mt-modal-body"></div>
    </div>`;
    document.body.appendChild(modalEl);
    modalEl.addEventListener('click', ev => { if (ev.target === modalEl) closeModal(); });
    $('#mt-modal-close', modalEl).addEventListener('click', closeModal);
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && modalEl && !modalEl.classList.contains('hidden')) {
        if (!document.getElementById('pt-image-preview')) closeModal();
      }
    });
  }
  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.add('hidden');
    unlockModalScroll();
    if (currentCleanup) { try { currentCleanup(); } catch (e) { /* ignore */ } currentCleanup = null; }
  }

  // ================= Tool 6: 图片压缩 & 转格式 =================
  function encodeImageOnce(img, mime, quality, scale) {
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);
    return canvasToBlob(c, mime, mime === 'image/png' ? undefined : quality).then(blob => ({ blob, w, h }));
  }
  async function encodeToTarget(img, mime, target, startQuality) {
    let scale = 1;
    let q = Math.max(0.25, Math.min(0.95, startQuality || 0.85));
    let res = null;
    for (let i = 0; i < 9; i++) {
      res = await encodeImageOnce(img, mime, q, scale);
      if (res.blob.size <= target || scale < 0.18) break;
      if (mime === 'image/png') { scale *= 0.82; }
      else if (q > 0.38) { q = Math.max(0.32, q * 0.78); }
      else { scale *= 0.84; q = 0.68; }
    }
    return res;
  }
  function openCompress(body) {
    body.innerHTML = `${localNote()}
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="mt-cmp-files" accept="image/*,.heic,.heif" multiple />选择图片</label>
        <span class="it-muted" id="mt-cmp-count">先选图片</span>
      </div>
      <div class="it-control-grid">
        <label class="it-field"><span class="pt-label">输出格式</span>
          <select id="mt-cmp-format"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select>
        </label>
        <label class="it-field"><span class="pt-label">目标体积</span>
          <select id="mt-cmp-target">
            <option value="">手动调质量</option>
            <option value="204800">目标 ≤ 200KB</option>
            <option value="512000">目标 ≤ 500KB</option>
            <option value="1048576">目标 ≤ 1MB</option>
            <option value="2097152">目标 ≤ 2MB</option>
          </select>
        </label>
      </div>
      ${rangeRow('mt-cmp-quality', '压缩质量', 20, 100, 80, '%')}
      <div class="pt-row">
        <button type="button" class="pt-primary" id="mt-cmp-run">开始压缩</button>
        <button type="button" class="pt-secondary" id="mt-cmp-save" disabled>一键保存全部 (0张)</button>
        <button type="button" class="pt-secondary it-hidden" id="mt-cmp-zip" disabled>打包 ZIP</button>
        <span class="it-muted" id="mt-cmp-status">选好图片后点「开始压缩」，HEIC 也能直接处理。</span>
      </div>
      <div id="mt-cmp-list" class="mt-result-list"></div>
      <div class="it-muted">导出图已清掉定位和拍摄信息；PNG 会通过缩放控制体积。</div>`;

    let files = [];
    let results = [];
    const listEl = $('#mt-cmp-list', body);
    const statusEl = $('#mt-cmp-status', body);
    const zipBtn = $('#mt-cmp-zip', body);
    const saveBtn = $('#mt-cmp-save', body);
    bindRange(body, 'mt-cmp-quality', '%');
    function updateCmpButtons() {
      const n = results.length;
      saveBtn.disabled = !n;
      saveBtn.textContent = (window.onerlandSaveAllLabel || (x => `直接下载全部 (${x}张)`))(n);
      zipBtn.disabled = n < 2;
      zipBtn.classList.toggle('it-hidden', n < 2);
    }
    function revokeResults() {
      results.forEach(r => { if (r.url) URL.revokeObjectURL(r.url); });
      results = []; listEl.innerHTML = ''; updateCmpButtons();
    }
    function renderResults() {
      listEl.innerHTML = results.map((r, i) => `<button type="button" class="mt-result-item" data-cmp-result="${i}">
        <img src="${r.url}" alt="" />
        <span class="mt-result-main">
          <strong>${esc(r.fileName)}</strong>
          <span class="it-muted">${fmtBytes(r.origSize)} → ${fmtBytes(r.newSize)}（${r.newSize <= r.origSize ? '省 ' + Math.round((1 - r.newSize / r.origSize) * 100) + '%' : '增大 ' + Math.round((r.newSize / r.origSize - 1) * 100) + '%'}）</span>
        </span>
        <span class="mt-result-badge">预览 / 保存</span>
      </button>`).join('');
    }
    async function loadAnyImage(file) {
      let blob = file;
      const isHeic = /heic|heif/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');
      if (isHeic) {
        statusEl.textContent = '正在准备 HEIC 图片（首次会稍等几秒）…';
        const heic2any = await ensureHeic2Any();
        const out = await heic2any({ blob: file, toType: 'image/png', quality: 0.95 });
        blob = Array.isArray(out) ? out[0] : out;
      }
      const loaded = await loadImageBlob(blob);
      const img = loaded.img;
      URL.revokeObjectURL(loaded.url);
      return img;
    }
    $('#mt-cmp-files', body).addEventListener('change', ev => {
      files = Array.from(ev.target.files || []);
      revokeResults();
      $('#mt-cmp-count', body).textContent = files.length ? `已选择 ${files.length} 张` : '先选图片';
      statusEl.textContent = files.length ? `待处理 ${files.length} 张` : '选好图片后点「开始压缩」';
      ev.target.value = '';
    });
    $('#mt-cmp-run', body).addEventListener('click', async () => {
      if (!files.length) return toast('请先选择至少一张图片');
      const btn = $('#mt-cmp-run', body);
      if (btn.disabled) return;
      const oldLabel = btn.textContent;
      btn.disabled = true;
      revokeResults();
      const mime = $('#mt-cmp-format', body).value;
      const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
      const ext = extMap[mime] || 'jpg';
      const quality = (Number($('#mt-cmp-quality', body).value) || 80) / 100;
      const target = Number($('#mt-cmp-target', body).value) || 0;
      try {
        const needHeic = files.some(f => /heic|heif/i.test(f.type || '') || /\.(heic|heif)$/i.test(f.name || ''));
        if (needHeic && !window.heic2any) {
          btn.textContent = '正在处理 HEIC 图片…';
          statusEl.textContent = '第一次处理 HEIC 稍等片刻，准备好后会自动继续…';
          await ensureHeic2Any();
          btn.textContent = '正在压缩…';
        }
        for (let i = 0; i < files.length; i++) {
          statusEl.textContent = `处理中 ${i + 1} / ${files.length}：${files[i].name}`;
          await tick();
          try {
            const img = await loadAnyImage(files[i]);
            let res;
            if (target > 0) res = await encodeToTarget(img, mime, target, quality);
            else res = await encodeImageOnce(img, mime, quality, 1);
            results.push({
              blob: res.blob, url: URL.createObjectURL(res.blob),
              origSize: files[i].size, newSize: res.blob.size,
              fileName: `${safeName(files[i].name)}-${Date.now().toString(36).slice(-4)}.${ext}`
            });
            renderResults();
          } catch (err) {
            toast(`${files[i].name} 处理失败：${err && err.message ? err.message : '请重试'}`);
          }
        }
        statusEl.textContent = results.length ? `已完成 ${results.length} / ${files.length} 张，点击结果可预览保存` : '未能生成结果，请检查图片格式';
        updateCmpButtons();
      } catch (err) {
        statusEl.textContent = `工具加载失败，请检查网络后重试：${err && err.message ? err.message : '请重试'}`;
        toast('工具没准备好，请检查网络后重试');
      } finally {
        btn.disabled = false; btn.textContent = oldLabel;
      }
    });
    listEl.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-cmp-result]');
      if (!btn) return;
      const r = results[Number(btn.dataset.cmpResult)];
      if (!r) return;
      preview(r.url, { title: '压缩结果预览', hint: '长按保存图片 / 也可点击下方下载', fileName: r.fileName, alt: '压缩结果' });
    });
    saveBtn.addEventListener('click', async () => {
      if (!results.length) return toast('请先点击「开始压缩」');
      await window.onerlandSaveAllImages(results.map(r => ({ blob: r.blob, url: r.url, fileName: r.fileName })), {
        title: '图片压缩结果', prefix: 'compressed'
      });
    });
    zipBtn.addEventListener('click', async () => {
      if (results.length < 2) return toast('单张结果已直接保存，无需打包 ZIP');
      const old = zipBtn.textContent; zipBtn.disabled = true;
      try {
        zipBtn.textContent = '正在打包…';
        const JSZip = await loadJSZip();
        zipBtn.textContent = '打包中…';
        const zip = new JSZip();
        results.forEach((r, i) => zip.file(`${String(i + 1).padStart(2, '0')}-${r.fileName}`, r.blob));
        const blob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(blob, `compressed-${Date.now()}.zip`);
        toast('已生成 ZIP 压缩包');
      } catch (err) { toast(err && err.message ? err.message : '打包失败'); }
      finally { updateCmpButtons(); zipBtn.textContent = old; }
    });
    return () => revokeResults();
  }

  // ================= Tool 7: 万能打码 =================
  function openCensor(body) {
    body.innerHTML = `${localNote()}
      <div class="it-tabs" id="mt-cen-tabs">
        <button type="button" class="it-tab is-on" data-cen-tab="portrait">人像打码</button>
        <button type="button" class="it-tab" data-cen-tab="shot">截图打码</button>
      </div>
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="mt-cen-file" accept="image/*" />选择图片</label>
        <span class="it-muted" id="mt-cen-info">先选图片</span>
      </div>
      <div id="mt-cen-portrait-panel" class="it-panel">
        <div class="pt-row">
          <label class="pt-label" for="mt-cen-style">打码样式</label>
          <select id="mt-cen-style"><option value="mosaic">马赛克</option><option value="blur">模糊</option><option value="solid">纯色块</option></select>
          <button type="button" class="pt-secondary" id="mt-cen-face">识别人脸</button>
          <button type="button" class="pt-secondary" id="mt-cen-undo">撤销上一笔</button>
          <button type="button" class="pt-secondary" id="mt-cen-reset">重置原图</button>
        </div>
        <div class="it-muted" id="mt-cen-hint">点「识别人脸」自动找脸（点框可切换打码 / 保留，漏掉的直接手动拉框）。</div>
      </div>
      <div id="mt-cen-shot-panel" class="it-panel it-hidden">
        <div class="it-tabs" id="mt-cen-shot-tools">
          <button type="button" class="it-tab is-on" data-shot-tool="sample">吸色无痕盖字</button>
          <button type="button" class="it-tab" data-shot-tool="avatar">头像快遮</button>
          <button type="button" class="it-tab" data-shot-tool="brush">自由涂抹</button>
        </div>
        <div class="pt-row">
          <label class="pt-label" for="mt-cen-shot-style">样式</label>
          <select id="mt-cen-shot-style"><option value="mosaic">马赛克</option><option value="blur">模糊</option><option value="solid">纯色块</option></select>
          <label class="pt-label" id="mt-cen-shape-wrap" for="mt-cen-shape">形状</label>
          <select id="mt-cen-shape"><option value="circle">圆形</option><option value="square">方形</option></select>
          <button type="button" class="pt-secondary" id="mt-cen-shot-undo">撤销上一步</button>
          <button type="button" class="pt-secondary" id="mt-cen-shot-reset">重置原图</button>
        </div>
        <div id="mt-cen-brush-wrap" class="it-hidden">${rangeRow('mt-cen-brush', '画笔粗细', 4, 96, 32, 'px')}<div class="it-muted">最细档 4px，适合放大后描边补字；默认 32px 不变。</div></div>
        <div class="it-muted" id="mt-cen-shot-hint">盖字：框住文字，自动取周围颜色盖住；头像：点一下即可遮住；涂抹：按住拖动，可调粗细。</div>
      </div>
      <style>
        #mt-cen-stage { position: relative !important; display: flex !important; align-items: center !important; justify-content: center !important; width: 100% !important; height: clamp(160px, 46dvh, 460px) !important; min-height: 0 !important; max-height: 46dvh !important; padding: 6px !important; overflow: hidden !important; box-sizing: border-box !important; touch-action: none; }
        #mt-cen-stage.is-collapsed { display: none !important; }
        #mt-cen-stage .mt-canvas-wrap { position: relative !important; display: block !important; flex: 0 0 auto !important; max-width: 100% !important; max-height: 100% !important; margin: 0 !important; overflow: visible !important; line-height: 0; transform-origin: center center; will-change: transform; }
        #mt-cen-stage.is-zoomed { cursor: grab; }
        #mt-cen-stage.is-panning { cursor: grabbing; }
        #mt-cen-stage .mt-canvas { display: block !important; width: auto !important; height: auto !important; max-width: 100% !important; max-height: 100% !important; margin: 0 !important; object-fit: contain !important; touch-action: none; }
        #mt-cen-stage .mt-face-overlay { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; touch-action: pan-y; }
        .mt-cen-preview-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
        .mt-cen-preview-label { font-size: 12px; font-weight: 700; color: #475569; }
        .mt-cen-preview-toggle { min-height: 30px; padding: 0 10px; font-size: 12px; }
        .mt-cen-zoom-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .mt-cen-zoom-btn { min-height: 30px; min-width: 34px; padding: 0 10px; font-size: 12px; }
        .mt-cen-zoom-val { min-width: 46px; text-align: center; font-size: 12px; font-weight: 700; color: #475569; font-variant-numeric: tabular-nums; }
        .mt-cen-zoom-tip { font-size: 11px; color: #94a3b8; }
      </style>
      <div class="mt-cen-preview-bar">
        <span class="mt-cen-preview-label">预览区（放大细打，可收起，不挡功能键）</span>
        <div class="mt-cen-zoom-bar">
          <button type="button" class="pt-secondary mt-cen-zoom-btn" id="mt-cen-zoom-out" aria-label="缩小预览">−</button>
          <span class="mt-cen-zoom-val" id="mt-cen-zoom-val">100%</span>
          <button type="button" class="pt-secondary mt-cen-zoom-btn" id="mt-cen-zoom-in" aria-label="放大预览">＋</button>
          <button type="button" class="pt-secondary mt-cen-zoom-btn" id="mt-cen-zoom-reset">复位</button>
        </div>
        <button type="button" class="pt-secondary mt-cen-preview-toggle" id="mt-cen-preview-toggle" aria-controls="mt-cen-stage" aria-expanded="true">收起预览</button>
      </div>
      <div class="mt-cen-zoom-tip" id="mt-cen-zoom-tip">双指捏合缩放、双指拖动平移；电脑滚轮缩放、按住空格或右键拖动平移。</div>
      <div class="mt-cen-stage" id="mt-cen-stage">
        <div class="mt-canvas-wrap">
          <canvas id="mt-cen-canvas" class="mt-canvas"></canvas>
          <div id="mt-cen-overlay" class="mt-face-overlay it-hidden"></div>
        </div>
        <div id="mt-cen-empty" class="it-pen-empty">先选一张图片开始打码</div>
      </div>
      <div class="pt-row"><button type="button" class="pt-primary" id="mt-cen-export">导出图片</button><span class="it-muted">导出高清图（已清定位和拍摄信息）</span></div>`;

    const canvas = $('#mt-cen-canvas', body);
    const ctx = canvas.getContext('2d');
    const overlay = $('#mt-cen-overlay', body);
    const emptyEl = $('#mt-cen-empty', body);
    const cenStage = $('#mt-cen-stage', body);
    const previewToggle = $('#mt-cen-preview-toggle', body);
    let baseCanvas = null, baseCtx = null, objectUrl = '';
    let sourceImg = null, sourceW = 0, sourceH = 0;
    let tab = 'portrait', shotTool = 'sample';
    let faceCandidates = [];
    let portraitManual = [];
    let shotMasks = [];
    let active = null, drawing = false, startPt = null;
    let workMask = null, workEffect = null, workSmall = null, workRegion = null;
    function zeroCanvas(c) { if (c) { c.width = 0; c.height = 0; } }
    function releaseWorkCanvases() {
      zeroCanvas(workMask); zeroCanvas(workEffect); zeroCanvas(workSmall); zeroCanvas(workRegion);
      workMask = workEffect = workSmall = workRegion = null;
    }
    function workCanvas(kind, w, h) {
      let c;
      if (kind === 'mask') { if (!workMask) workMask = document.createElement('canvas'); c = workMask; }
      else if (kind === 'effect') { if (!workEffect) workEffect = document.createElement('canvas'); c = workEffect; }
      else if (kind === 'small') { if (!workSmall) workSmall = document.createElement('canvas'); c = workSmall; }
      else { if (!workRegion) workRegion = document.createElement('canvas'); c = workRegion; }
      c.width = Math.max(1, w); c.height = Math.max(1, h);
      return c;
    }
    bindRange(body, 'mt-cen-brush', 'px');

    function renderFaceOverlay() {
      const show = tab === 'portrait' && !!baseCanvas;
      overlay.classList.toggle('it-hidden', !show);
      if (!show) { overlay.innerHTML = ''; return; }
      const w = baseCanvas.width, h = baseCanvas.height;
      overlay.innerHTML = faceCandidates.map((f, i) => `<button type="button" class="mt-face-box ${f.keep ? 'is-keep' : ''}" data-face="${i}" style="left:${(f.x / w * 100).toFixed(3)}%;top:${(f.y / h * 100).toFixed(3)}%;width:${(f.w / w * 100).toFixed(3)}%;height:${(f.h / h * 100).toFixed(3)}%"><span>${f.keep ? '保留' : '打码'}</span></button>`).join('');
    }
    function applyEffect(mainCtx, drawMaskShape, styleVal, opt) {
      opt = opt || {};
      const src = opt.src || baseCanvas;
      if (!src) return;
      const w = opt.w || src.width || baseCanvas.width;
      const h = opt.h || src.height || baseCanvas.height;
      const sx = opt.sx || 1, sy = opt.sy || 1, tx = opt.tx || 0, ty = opt.ty || 0;
      const m = workCanvas('mask', w, h);
      const mc = m.getContext('2d');
      mc.setTransform(1, 0, 0, 1, 0, 0);
      mc.clearRect(0, 0, w, h);
      mc.save();
      mc.setTransform(sx, 0, 0, sy, tx, ty);
      mc.fillStyle = '#fff'; mc.strokeStyle = '#fff'; drawMaskShape(mc);
      mc.restore();
      const e = workCanvas('effect', w, h);
      const ec = e.getContext('2d');
      ec.setTransform(1, 0, 0, 1, 0, 0);
      ec.globalCompositeOperation = 'source-over';
      ec.filter = 'none';
      ec.clearRect(0, 0, w, h);
      if (styleVal === 'mosaic') {
        const factor = Math.max(6, Math.round(Math.min(w, h) / 70));
        const sw = Math.max(1, Math.round(w / factor)), sh = Math.max(1, Math.round(h / factor));
        const small = workCanvas('small', sw, sh);
        const sc = small.getContext('2d');
        sc.clearRect(0, 0, sw, sh);
        sc.imageSmoothingEnabled = true;
        sc.drawImage(src, 0, 0, w, h, 0, 0, sw, sh);
        ec.imageSmoothingEnabled = false;
        ec.drawImage(small, 0, 0, sw, sh, 0, 0, w, h);
      } else if (styleVal === 'blur') {
        if ('filter' in ec) ec.filter = 'blur(10px)';
        ec.drawImage(src, 0, 0, w, h, 0, 0, w, h);
        ec.filter = 'none';
      } else {
        ec.fillStyle = '#0f172a'; ec.fillRect(0, 0, w, h);
      }
      ec.globalCompositeOperation = 'destination-in';
      ec.drawImage(m, 0, 0, w, h, 0, 0, w, h);
      ec.globalCompositeOperation = 'source-over';
      mainCtx.drawImage(e, 0, 0, w, h, 0, 0, w, h);
    }
    function strokeBrushShape(mask, c) {
      c.lineWidth = mask.size; c.lineCap = 'round'; c.lineJoin = 'round';
      if (mask.points.length === 1) {
        c.beginPath(); c.arc(mask.points[0].x, mask.points[0].y, mask.size / 2, 0, Math.PI * 2); c.fill();
      } else {
        c.beginPath();
        mask.points.forEach((p, i) => { if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
        c.stroke();
      }
    }
    function avatarShape(mask, c) {
      if (mask.shape === 'circle') { c.beginPath(); c.arc(mask.x, mask.y, mask.r, 0, Math.PI * 2); c.fill(); }
      else c.fillRect(mask.x - mask.r, mask.y - mask.r, mask.r * 2, mask.r * 2);
    }
    function maskBBox(mask) {
      if (mask.type === 'rect') return { x: mask.x, y: mask.y, w: mask.w, h: mask.h };
      if (mask.type === 'avatar') return { x: mask.x - mask.r, y: mask.y - mask.r, w: mask.r * 2, h: mask.r * 2 };
      if (mask.type === 'brush') {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        mask.points.forEach(pt => { x0 = Math.min(x0, pt.x); y0 = Math.min(y0, pt.y); x1 = Math.max(x1, pt.x); y1 = Math.max(y1, pt.y); });
        const pad = mask.size / 2 + 2;
        return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
      }
      return null;
    }
    function drawActivePreview() {
      if (!active) return;
      ctx.save();
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      if (active.type === 'rect' || active.type === 'sample') {
        const x = Math.min(active.x1, active.x2), y = Math.min(active.y1, active.y2);
        const w = Math.abs(active.x2 - active.x1), h = Math.abs(active.y2 - active.y1);
        ctx.strokeRect(x, y, w, h);
      } else if (active.type === 'avatar') {
        ctx.beginPath();
        if ($('#mt-cen-shape', body).value === 'circle') ctx.arc(active.x, active.y, active.r, 0, Math.PI * 2);
        else ctx.rect(active.x - active.r, active.y - active.r, active.r * 2, active.r * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    function render() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!baseCanvas) return;
      ctx.drawImage(baseCanvas, 0, 0);
      if (tab === 'portrait') {
        const styleVal = $('#mt-cen-style', body).value;
        faceCandidates.forEach(f => { if (!f.keep) applyEffect(ctx, c => c.fillRect(f.x, f.y, f.w, f.h), styleVal); });
        portraitManual.forEach(m => applyEffect(ctx, c => c.fillRect(m.x, m.y, m.w, m.h), m.style || styleVal));
        drawActivePreview();
      } else {
        shotMasks.forEach(mask => {
          if (mask.type === 'sample') {
            ctx.fillStyle = mask.color; ctx.fillRect(mask.x, mask.y, mask.w, mask.h);
          } else if (mask.type === 'avatar') {
            applyEffect(ctx, c => avatarShape(mask, c), mask.style);
          } else if (mask.type === 'brush') {
            applyEffect(ctx, c => strokeBrushShape(mask, c), mask.style);
          }
        });
        if (active && active.type === 'brush') {
          const temp = active;
          applyEffect(ctx, c => strokeBrushShape(temp, c), temp.style);
        }
        drawActivePreview();
      }
    }
    const censorWrap = canvas.parentElement;
    const zoomValEl = $('#mt-cen-zoom-val', body);
    const CEN_ZOOM_MIN = 1, CEN_ZOOM_MAX = 8;
    let fitW = 0, fitH = 0;
    const censorView = { z: 1, tx: 0, ty: 0 };
    function clampCensorView() {
      censorView.z = Math.min(CEN_ZOOM_MAX, Math.max(CEN_ZOOM_MIN, censorView.z));
      const maxTx = Math.max(0, (censorView.z - 1) * fitW / 2);
      const maxTy = Math.max(0, (censorView.z - 1) * fitH / 2);
      censorView.tx = Math.min(maxTx, Math.max(-maxTx, censorView.tx));
      censorView.ty = Math.min(maxTy, Math.max(-maxTy, censorView.ty));
    }
    function applyCensorView() {
      clampCensorView();
      const z = censorView.z;
      if (censorWrap) censorWrap.style.transform = `translate(${censorView.tx.toFixed(2)}px, ${censorView.ty.toFixed(2)}px) scale(${z.toFixed(4)})`;
      cenStage.classList.toggle('is-zoomed', z > 1.001);
      if (zoomValEl) zoomValEl.textContent = Math.round(z * 100) + '%';
    }
    function resetCensorView() {
      censorView.z = 1; censorView.tx = 0; censorView.ty = 0;
      applyCensorView();
    }
    function zoomCensorAt(clientX, clientY, nextZ) {
      if (!fitW || !fitH || !canvas.width) return;
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const p = {
        x: (clientX - r.left) * canvas.width / r.width,
        y: (clientY - r.top) * canvas.height / r.height
      };
      const z0 = censorView.z;
      const z1 = Math.min(CEN_ZOOM_MAX, Math.max(CEN_ZOOM_MIN, nextZ));
      if (z1 === z0) return;
      const s = fitW / canvas.width;
      censorView.tx += (p.x - canvas.width / 2) * (z0 - z1) * s;
      censorView.ty += (p.y - canvas.height / 2) * (z0 - z1) * s;
      censorView.z = z1;
      applyCensorView();
    }
    function fitCensorCanvas() {
      if (!canvas.width || !canvas.height) return;
      if (!cenStage || !cenStage.clientHeight) return;
      const availW = Math.max(80, cenStage.clientWidth - 12);
      const availH = Math.max(80, cenStage.clientHeight - 12);
      const scale = Math.min(1, availW / canvas.width, availH / canvas.height);
      const cw = Math.max(1, Math.floor(canvas.width * scale));
      const ch = Math.max(1, Math.floor(canvas.height * scale));
      fitW = cw; fitH = ch;
      canvas.style.setProperty('width', cw + 'px', 'important');
      canvas.style.setProperty('height', ch + 'px', 'important');
      canvas.style.setProperty('max-width', '100%', 'important');
      canvas.style.setProperty('max-height', '100%', 'important');
      if (censorWrap) {
        censorWrap.style.setProperty('width', cw + 'px', 'important');
        censorWrap.style.setProperty('height', ch + 'px', 'important');
        censorWrap.style.setProperty('max-width', '100%', 'important');
        censorWrap.style.setProperty('max-height', '100%', 'important');
      }
      resetCensorView();
    }
    let previewCollapsed = false;
    function setPreviewCollapsed(next) {
      previewCollapsed = !!next;
      cenStage.classList.toggle('is-collapsed', previewCollapsed);
      previewToggle.setAttribute('aria-expanded', previewCollapsed ? 'false' : 'true');
      previewToggle.textContent = previewCollapsed ? '展开预览' : '收起预览';
      if (!previewCollapsed) requestAnimationFrame(() => fitCensorCanvas());
    }
    previewToggle.addEventListener('click', () => setPreviewCollapsed(!previewCollapsed));
    function getPt(ev) {
      /* getBoundingClientRect 已包含预览缩放/平移变换，坐标换算自动跟随缩放，导出与所见一致 */
      const r = canvas.getBoundingClientRect();
      return {
        x: (ev.clientX - r.left) * canvas.width / Math.max(1, r.width),
        y: (ev.clientY - r.top) * canvas.height / Math.max(1, r.height)
      };
    }
    function getCanvasPt(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      return {
        x: (clientX - r.left) * canvas.width / Math.max(1, r.width),
        y: (clientY - r.top) * canvas.height / Math.max(1, r.height)
      };
    }
    function sampleBorderColor(x, y, w, h) {
      if (!baseCtx) return '#f1f5f9';
      const x0 = Math.max(0, Math.floor(x - 8)), y0 = Math.max(0, Math.floor(y - 8));
      const x1 = Math.min(baseCanvas.width, Math.ceil(x + w + 8)), y1 = Math.min(baseCanvas.height, Math.ceil(y + h + 8));
      if (x1 <= x0 || y1 <= y0) return '#f1f5f9';
      try {
        const data = baseCtx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        const bw = x1 - x0;
        let r = 0, g = 0, b = 0, n = 0;
        for (let py = 0; py < y1 - y0; py += 2) {
          for (let px = 0; px < bw; px += 2) {
            const gx = x0 + px, gy = y0 + py;
            if (gx >= x && gx < x + w && gy >= y && gy < y + h) continue;
            const idx = (py * bw + px) * 4;
            r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; n++;
          }
        }
        if (!n) return '#f1f5f9';
        const toHex = v => Math.round(v / n).toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
      } catch (e) { return '#f1f5f9'; }
    }
    async function detectFaces() {
      const hint = $('#mt-cen-hint', body);
      faceCandidates = [];
      renderFaceOverlay();
      if (!baseCanvas) return;
      hint.textContent = '正在准备人脸识别工具（首次会稍等几秒）…';
      try {
        const api = await ensureCensorFaceApi(msg => { hint.textContent = msg; });
        hint.textContent = '正在识别人脸…';
        await tick();
        const options = new api.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 });
        const dets = await api.detectAllFaces(baseCanvas, options);
        if (!dets || !dets.length) {
          hint.textContent = '没找到正面人脸，直接在图上拉框打码吧（侧脸也可以）。';
          render(); return;
        }
        faceCandidates = dets.map(d => {
          const b = d.box || d.boundingBox || d;
          const x = Math.max(0, b.x), y = Math.max(0, b.y);
          return {
            x, y,
            w: Math.max(1, Math.min(baseCanvas.width - x, b.width)),
            h: Math.max(1, Math.min(baseCanvas.height - y, b.height)),
            keep: false
          };
        });
        hint.textContent = `找到 ${faceCandidates.length} 张人脸，点框可切换「打码 / 保留」；漏掉的直接在图上拉框。`;
        renderFaceOverlay(); render();
        return;
      } catch (e) {
        /* 旧版桌面 Chrome 可尝试原生 FaceDetector，否则直接提示手动框选 */
        try {
          if ('FaceDetector' in window) {
            hint.textContent = '正在换一种方式识别人脸…';
            const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 20 });
            const faces = await detector.detect(baseCanvas);
            if (faces && faces.length) {
              faceCandidates = faces.map(f => ({
                x: Math.max(0, f.boundingBox.x), y: Math.max(0, f.boundingBox.y),
                w: Math.min(baseCanvas.width - f.boundingBox.x, f.boundingBox.width),
                h: Math.min(baseCanvas.height - f.boundingBox.y, f.boundingBox.height),
                keep: false
              }));
              hint.textContent = `找到 ${faceCandidates.length} 张人脸，点框可切换「打码 / 保留」；漏掉的直接在图上拉框。`;
              renderFaceOverlay(); render();
              return;
            }
          }
        } catch (e2) { /* ignore */ }
        hint.textContent = '自动识别没成功，直接在图上拉框打码吧（侧脸也可以）。';
        render();
      }
    }
    function updateShotUI() {
      const shapeWrap = $('#mt-cen-shape-wrap', body), shapeSel = $('#mt-cen-shape', body);
      const brushWrap = $('#mt-cen-brush-wrap', body);
      if (shapeWrap) shapeWrap.classList.toggle('it-hidden', shotTool !== 'avatar');
      if (shapeSel) shapeSel.classList.toggle('it-hidden', shotTool !== 'avatar');
      if (brushWrap) brushWrap.classList.toggle('it-hidden', shotTool !== 'brush');
      const hint = $('#mt-cen-shot-hint', body);
      if (hint) {
        if (shotTool === 'sample') hint.textContent = '盖字：框住文字，自动取周围颜色盖住。';
        else if (shotTool === 'avatar') hint.textContent = '头像：点一下图片就能盖住。';
        else hint.textContent = '涂抹：按住拖动给文字打码，可调画笔粗细。';
      }
    }

    $('#mt-cen-tabs', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-cen-tab]');
      if (!btn) return;
      tab = btn.dataset.cenTab;
      $all('[data-cen-tab]', body).forEach(b => b.classList.toggle('is-on', b === btn));
      $('#mt-cen-portrait-panel', body).classList.toggle('it-hidden', tab !== 'portrait');
      $('#mt-cen-shot-panel', body).classList.toggle('it-hidden', tab !== 'shot');
      active = null; drawing = false;
      releaseWorkCanvases();
      renderFaceOverlay();
      if (tab === 'shot') updateShotUI();
      render();
    });
    $('#mt-cen-shot-tools', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-shot-tool]');
      if (!btn) return;
      shotTool = btn.dataset.shotTool;
      $all('[data-shot-tool]', body).forEach(b => b.classList.toggle('is-on', b === btn));
      updateShotUI();
    });
    overlay.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-face]');
      if (!btn) return;
      ev.stopPropagation();
      const i = Number(btn.dataset.face);
      if (faceCandidates[i]) { faceCandidates[i].keep = !faceCandidates[i].keep; renderFaceOverlay(); render(); }
    });
    $('#mt-cen-file', body).addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        const loaded = await loadImageBlob(f);
        objectUrl = loaded.url;
        const img = loaded.img;
        releaseWorkCanvases();
        if (baseCanvas) zeroCanvas(baseCanvas);
        sourceImg = img; sourceW = img.naturalWidth; sourceH = img.naturalHeight;
        /* 编辑/预览长边封顶 1280，避免手机为多份 3000px+ 画布爆显存；
           导出时再按 sourceImg 原始分辨率重绘。 */
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        baseCanvas = document.createElement('canvas'); baseCanvas.width = w; baseCanvas.height = h;
        baseCtx = baseCanvas.getContext('2d');
        baseCtx.drawImage(img, 0, 0, w, h);
        canvas.width = w; canvas.height = h;
        setPreviewCollapsed(false);
        resetCensorView();
        fitCensorCanvas();
        faceCandidates = []; portraitManual = []; shotMasks = []; active = null;
        emptyEl.classList.add('it-hidden');
        overlay.innerHTML = '';
        $('#mt-cen-info', body).textContent = `${f.name} · ${img.naturalWidth}×${img.naturalHeight}`;
        render();
        $('#mt-cen-hint', body).textContent = '图片已选好，点「识别人脸」自动找脸，也可以直接拉框。';
      } catch (err) { toast('图片读取失败'); }
      ev.target.value = '';
    });
    $('#mt-cen-face', body).addEventListener('click', () => { if (!baseCanvas) return toast('请先选择一张图片'); detectFaces(); });
    $('#mt-cen-undo', body).addEventListener('click', () => {
      if (!portraitManual.length) return toast('暂无可撤销的手动打码');
      portraitManual.pop(); render();
    });
    $('#mt-cen-reset', body).addEventListener('click', () => {
      portraitManual = []; faceCandidates = []; active = null;
      renderFaceOverlay(); render();
      $('#mt-cen-hint', body).textContent = '已回到原图，可再点「识别人脸」或直接拉框。';
    });
    $('#mt-cen-shot-undo', body).addEventListener('click', () => {
      if (!shotMasks.length) return toast('暂无可撤销的打码');
      shotMasks.pop(); active = null; render();
    });
    $('#mt-cen-shot-reset', body).addEventListener('click', () => { shotMasks = []; active = null; render(); toast('已重置原图'); });

    const cenPointers = new Map();
    let pinchGesture = null;
    let panDrag = null;
    function pointerPair() {
      const arr = Array.from(cenPointers.values());
      return arr.length >= 2 ? [arr[0], arr[1]] : null;
    }
    function beginPinch() {
      const pair = pointerPair();
      if (!pair) return;
      const dx = pair[0].x - pair[1].x, dy = pair[0].y - pair[1].y;
      pinchGesture = {
        dist: Math.max(1, Math.hypot(dx, dy)),
        midX: (pair[0].x + pair[1].x) / 2,
        midY: (pair[0].y + pair[1].y) / 2,
        z: censorView.z, tx: censorView.tx, ty: censorView.ty,
        meta: getCanvasPt((pair[0].x + pair[1].x) / 2, (pair[0].y + pair[1].y) / 2)
      };
      drawing = false; active = null; render();
    }
    function movePinch() {
      const pair = pointerPair();
      if (!pinchGesture || !pair || !fitW) return;
      const dx = pair[0].x - pair[1].x, dy = pair[0].y - pair[1].y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const midX = (pair[0].x + pair[1].x) / 2, midY = (pair[0].y + pair[1].y) / 2;
      const z1 = Math.min(CEN_ZOOM_MAX, Math.max(CEN_ZOOM_MIN, pinchGesture.z * dist / pinchGesture.dist));
      const s = fitW / canvas.width;
      censorView.z = z1;
      censorView.tx = pinchGesture.tx + (midX - pinchGesture.midX) + (pinchGesture.meta.x - canvas.width / 2) * (pinchGesture.z - z1) * s;
      censorView.ty = pinchGesture.ty + (midY - pinchGesture.midY) + (pinchGesture.meta.y - canvas.height / 2) * (pinchGesture.z - z1) * s;
      applyCensorView();
    }
    canvas.addEventListener('pointerdown', ev => {
      if (!baseCanvas) return;
      ev.preventDefault();
      try { if (canvas.setPointerCapture) canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      cenPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (cenPointers.size === 2) { beginPinch(); return; }
      if (cenPointers.size > 2) return;
      /* 桌面鼠标：右键 / 中键（或按住空格）拖动平移预览 */
      if (ev.pointerType === 'mouse' && (ev.button === 1 || ev.button === 2 || spaceHeld)) {
        panDrag = { x: ev.clientX, y: ev.clientY, tx: censorView.tx, ty: censorView.ty, id: ev.pointerId };
        cenStage.classList.add('is-panning');
        return;
      }
      if (ev.button === 1 || ev.button === 2) return;
      const p = getPt(ev); startPt = p; drawing = true;
      if (tab === 'portrait') active = { type: 'rect', x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      else if (shotTool === 'sample') active = { type: 'sample', x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      else if (shotTool === 'avatar') active = { type: 'avatar', x: p.x, y: p.y, r: Math.max(26, Math.min(baseCanvas.width, baseCanvas.height) * 0.07) };
      else active = { type: 'brush', points: [p], size: Number($('#mt-cen-brush', body).value) || 32, style: $('#mt-cen-shot-style', body).value };
      render();
    });
    canvas.addEventListener('pointermove', ev => {
      if (cenPointers.has(ev.pointerId)) cenPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pinchGesture) { if (cenPointers.size >= 2) { ev.preventDefault(); movePinch(); } return; }
      if (panDrag && panDrag.id === ev.pointerId) {
        ev.preventDefault();
        censorView.tx = panDrag.tx + (ev.clientX - panDrag.x);
        censorView.ty = panDrag.ty + (ev.clientY - panDrag.y);
        applyCensorView();
        return;
      }
      if (!drawing || !active) return;
      ev.preventDefault();
      const p = getPt(ev);
      if (active.type === 'rect' || active.type === 'sample') { active.x2 = p.x; active.y2 = p.y; }
      else if (active.type === 'avatar') { active.x = p.x; active.y = p.y; }
      else if (active.type === 'brush') { active.points.push(p); }
      render();
    });
    function finishPointer(ev) {
      if (ev && ev.pointerId !== undefined) cenPointers.delete(ev.pointerId);
      if (panDrag && ev && panDrag.id === ev.pointerId) {
        panDrag = null;
        cenStage.classList.remove('is-panning');
        return;
      }
      if (pinchGesture) {
        if (cenPointers.size < 2) pinchGesture = null;
        if (ev && ev.preventDefault) ev.preventDefault();
        return;
      }
      if (!drawing) return;
      drawing = false;
      if (ev && ev.preventDefault) ev.preventDefault();
      if (!active) return;
      if (active.type === 'rect') {
        const x = Math.min(active.x1, active.x2), y = Math.min(active.y1, active.y2);
        const w = Math.abs(active.x2 - active.x1), h = Math.abs(active.y2 - active.y1);
        if (w >= 6 && h >= 6) portraitManual.push({ type: 'rect', x, y, w, h, style: $('#mt-cen-style', body).value });
      } else if (active.type === 'sample') {
        const x = Math.min(active.x1, active.x2), y = Math.min(active.y1, active.y2);
        const w = Math.abs(active.x2 - active.x1), h = Math.abs(active.y2 - active.y1);
        if (w >= 4 && h >= 4) {
          const color = sampleBorderColor(x, y, w, h);
          shotMasks.push({ type: 'sample', x, y, w, h, color });
        } else toast('请拖拽框选要覆盖的文字区');
      } else if (active.type === 'avatar') {
        shotMasks.push({ type: 'avatar', x: active.x, y: active.y, r: active.r, shape: $('#mt-cen-shape', body).value, style: $('#mt-cen-shot-style', body).value });
      } else if (active.type === 'brush') {
        if (active.points.length) shotMasks.push({ type: 'brush', points: active.points, size: active.size, style: active.style });
      }
      active = null;
      render();
    }
    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', ev => {
      if (ev && ev.pointerId !== undefined) cenPointers.delete(ev.pointerId);
      if (cenPointers.size < 2) pinchGesture = null;
      if (panDrag && ev && panDrag.id === ev.pointerId) { panDrag = null; cenStage.classList.remove('is-panning'); }
      drawing = false; active = null; render();
    });
    canvas.addEventListener('contextmenu', ev => ev.preventDefault());
    canvas.addEventListener('wheel', ev => {
      if (!baseCanvas) return;
      ev.preventDefault();
      const factor = Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0018));
      zoomCensorAt(ev.clientX, ev.clientY, censorView.z * factor);
    }, { passive: false });
    let spaceHeld = false;
    const onSpaceKey = ev => {
      if (ev.code !== 'Space' && ev.key !== ' ') return;
      const t = ev.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      spaceHeld = ev.type === 'keydown';
      if (spaceHeld) ev.preventDefault();
    };
    window.addEventListener('keydown', onSpaceKey);
    window.addEventListener('keyup', onSpaceKey);
    const zoomInBtn = $('#mt-cen-zoom-in', body), zoomOutBtn = $('#mt-cen-zoom-out', body), zoomResetBtn = $('#mt-cen-zoom-reset', body);
    function zoomCensorCenter(mult) {
      const r = cenStage.getBoundingClientRect();
      zoomCensorAt(r.left + r.width / 2, r.top + r.height / 2, censorView.z * mult);
    }
    if (zoomInBtn) zoomInBtn.addEventListener('click', () => zoomCensorCenter(1.5));
    if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => zoomCensorCenter(1 / 1.5));
    if (zoomResetBtn) zoomResetBtn.addEventListener('click', () => resetCensorView());
    function renderOriginalExport() {
      const out = document.createElement('canvas');
      out.width = sourceW; out.height = sourceH;
      const octx = out.getContext('2d');
      octx.drawImage(sourceImg, 0, 0, sourceW, sourceH);
      const sx = sourceW / Math.max(1, baseCanvas.width);
      const sy = sourceH / Math.max(1, baseCanvas.height);
      const styleVal = tab === 'portrait'
        ? $('#mt-cen-style', body).value : $('#mt-cen-shot-style', body).value;
      const masks = [];
      if (tab === 'portrait') {
        faceCandidates.forEach(f => { if (!f.keep) masks.push({ type: 'rect', x: f.x, y: f.y, w: f.w, h: f.h, style: styleVal }); });
        portraitManual.forEach(m => masks.push({ type: 'rect', x: m.x, y: m.y, w: m.w, h: m.h, style: m.style || styleVal }));
      } else {
        shotMasks.forEach(m => masks.push(m));
      }
      masks.forEach(mask => {
        if (mask.type === 'sample') {
          octx.fillStyle = mask.color;
          octx.fillRect(mask.x * sx, mask.y * sy, mask.w * sx, mask.h * sy);
          return;
        }
        const bb = maskBBox(mask);
        if (!bb) return;
        const pad = 18;
        const rx = Math.max(0, Math.floor((bb.x - pad) * sx));
        const ry = Math.max(0, Math.floor((bb.y - pad) * sy));
        const rx2 = Math.min(sourceW, Math.ceil((bb.x + bb.w + pad) * sx));
        const ry2 = Math.min(sourceH, Math.ceil((bb.y + bb.h + pad) * sy));
        const rw = rx2 - rx, rh = ry2 - ry;
        if (rw <= 0 || rh <= 0) return;
        const region = workCanvas('region', rw, rh);
        const rc = region.getContext('2d');
        rc.setTransform(1, 0, 0, 1, 0, 0);
        rc.clearRect(0, 0, rw, rh);
        rc.drawImage(out, rx, ry, rw, rh, 0, 0, rw, rh);
        const drawShape = mask.type === 'rect'
          ? c => c.fillRect(mask.x, mask.y, mask.w, mask.h)
          : mask.type === 'avatar'
            ? c => avatarShape(mask, c)
            : c => strokeBrushShape(mask, c);
        applyEffect(rc, drawShape, mask.style || styleVal, {
          src: region, w: rw, h: rh, sx, sy, tx: -rx, ty: -ry
        });
        octx.drawImage(region, rx, ry);
      });
      const url = out.toDataURL('image/png');
      zeroCanvas(out);
      return url;
    }
    $('#mt-cen-export', body).addEventListener('click', () => {
      if (!baseCanvas || !sourceImg) return toast('请先选择一张图片');
      active = null; drawing = false; render();
      const dataUrl = renderOriginalExport();
      releaseWorkCanvases();
      preview(dataUrl, {
        title: '万能打码结果', hint: '长按保存图片 / 也可点击下方下载',
        fileName: `censor-${Date.now()}.png`, alt: '打码结果'
      });
    });
    updateShotUI();
    const onCensorResize = () => { fitCensorCanvas(); applyCensorView(); };
    window.addEventListener('resize', onCensorResize);
    return () => {
      window.removeEventListener('resize', onCensorResize);
      window.removeEventListener('keydown', onSpaceKey);
      window.removeEventListener('keyup', onSpaceKey);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = '';
      sourceImg = null; baseCanvas = null; baseCtx = null;
      faceCandidates = []; portraitManual = []; shotMasks = [];
      active = null; drawing = false; startPt = null;
      releaseWorkCanvases();
      zeroCanvas(canvas);
      overlay.innerHTML = '';
    };
  }

  // ================= Tool 8: A4 排版（PDF） =================
  function openA4(body) {
    body.innerHTML = `${localNote()}
      <div class="it-tabs mt-a4-tabs" id="mt-a4-tabs">
        <button type="button" class="it-tab is-on" data-a4-tab="layout">排版打印</button>
        <button type="button" class="it-tab" data-a4-tab="idbg">证件照换底</button>
      </div>
      <div id="mt-a4-layout-pane">
      <div class="it-file-row">
        <label class="it-file-btn it-file-pick"><span>选择图片</span><input type="file" id="mt-a4-files" accept="image/*" multiple aria-label="选择图片" /></label>
        <span class="it-muted" id="mt-a4-count">先选图片</span>
      </div>
      <div class="it-panel">
        <div class="it-control-grid">
          <label class="it-field"><span class="pt-label">排版模板</span>
            <select id="mt-a4-preset">
              <option value="card">专辑小卡 / 票根（55×85mm，A4 排 8–9 张）</option>
              <option value="idcard">身份证正反面（1:1 原尺寸上下同页）</option>
              <option value="ticket">票据 / 截图拼图（A4 2×2 省纸打印）</option>
              <option value="photo6">证件照（6 寸相纸 102×152mm）</option>
              <option value="custom">自定义尺寸（输入宽 / 高 cm）</option>
            </select>
          </label>
          <label class="it-field it-hidden" id="mt-a4-idphoto-wrap"><span class="pt-label">6 寸相纸证件照尺寸</span>
            <select id="mt-a4-idphoto"><option value="2.5x3.5">一寸（2.5×3.5cm）</option><option value="3.5x5.3">二寸（3.5×5.3cm）</option></select>
          </label>
          <div class="it-field it-hidden" id="mt-a4-custom-wrap">
            <span class="pt-label">自定义尺寸（cm）</span>
            <span class="it-control-grid">
              <label class="it-field"><input type="number" id="mt-a4-cw" min="1" max="20" step="0.1" value="5.4" inputmode="decimal" aria-label="宽度 cm" /></label>
              <label class="it-field"><input type="number" id="mt-a4-ch" min="1" max="28" step="0.1" value="8.5" inputmode="decimal" aria-label="高度 cm" /></label>
            </span>
          </div>
        </div>
        ${rangeRow('mt-a4-gap', '间距', 0, 12, 4, 'mm')}
        <div class="it-radio-row">
          <label><input type="checkbox" id="mt-a4-cut" checked /> 显示裁切虚线</label>
        </div>
      </div>
      <div class="it-grid-stage"><canvas id="mt-a4-preview" class="mt-a4-preview"></canvas></div>
      <div class="it-muted" id="mt-a4-info">A4 纸；选好图片后会自动排版</div>
      <div class="pt-row mt-a4-action-row">
        <button type="button" class="pt-primary" id="mt-a4-pdf">导出打印 PDF</button>
        <button type="button" class="pt-secondary" id="mt-a4-jpg">导出高清 JPG</button>
      </div>
      <div class="it-muted">只在导出 PDF 时准备工具，按标准 A4 尺寸生成，打印店打开不跑偏。</div>
      </div>
      <div id="mt-a4-idbg-pane" class="it-hidden">
        <div class="it-file-row">
          <label class="it-file-btn it-file-pick"><span>选择证件照</span><input type="file" id="mt-a4-idbg-file" accept="image/*" aria-label="选择证件照" /></label>
          <span class="it-muted" id="mt-a4-idbg-name">先选证件照</span>
        </div>
        <div class="it-panel">
          <div class="pt-label">背景底色</div>
          <div class="it-radio-row" id="mt-a4-idbg-colors">
            <label><input type="radio" name="mt-a4-idbg-color" value="#ffffff" checked /> 白底</label>
            <label><input type="radio" name="mt-a4-idbg-color" value="#d92b2b" /> 红底</label>
            <label><input type="radio" name="mt-a4-idbg-color" value="#438edb" /> 蓝底</label>
          </div>
          <div class="it-muted">自动识别人像并换底色，建议选纯色或简单背景的正面证件照。</div>
        </div>
        <div class="mt-cen-stage">
          <div class="mt-canvas-wrap">
            <canvas id="mt-a4-idbg-canvas" class="mt-canvas"></canvas>
            <div id="mt-a4-idbg-empty" class="it-pen-empty">选择证件照后点击「换底色」</div>
          </div>
        </div>
        <div class="it-muted" id="mt-a4-idbg-status">先选一张证件照</div>
        <div class="pt-row mt-a4-action-row mt-a4-action-row--3">
          <button type="button" class="pt-primary" id="mt-a4-idbg-run">换底色</button>
          <button type="button" class="pt-secondary" id="mt-a4-idbg-dl" disabled>直接下载原图</button>
          <button type="button" class="pt-secondary" id="mt-a4-idbg-to-layout" disabled>带入 6 寸相纸排版</button>
        </div>
      </div>`;

    let images = [];
    let objectUrls = [];
    const previewCanvas = $('#mt-a4-preview', body);
    const infoEl = $('#mt-a4-info', body);
    bindRange(body, 'mt-a4-gap', 'mm');

    function updatePresetUI() {
      const preset = $('#mt-a4-preset', body).value;
      $('#mt-a4-idphoto-wrap', body).classList.toggle('it-hidden', preset !== 'photo6');
      $('#mt-a4-custom-wrap', body).classList.toggle('it-hidden', preset !== 'custom');
      const hints = {
        card: '专辑小卡 / 票根 55×85mm，A4 可排 8–9 张并带虚线裁切线；多选图片轮流排列，单选自动重复。',
        idcard: '身份证按标准 85.6×54mm 实际尺寸 1:1，上下同页 A4 居中；请选择正面 / 反面两张图。',
        ticket: '票据 / 截图按 A4 2×2 四宫格排版，完整等比放入不裁切，省纸打印。',
        photo6: '6 寸相纸 102×152mm，按照所选一寸 / 二寸尺寸自动排版并居中，带裁切虚线。',
        custom: '输入单格宽 / 高（cm），按该尺寸自动铺满 A4 并居中；超出可打印区域会自动等比缩小。'
      };
      $('#mt-a4-info', body).dataset.hint = hints[preset] || '';
    }
    function drawContain(ctx, img, x, y, w, h) {
      const sc = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, h);
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    }
    function computeLayout() {
      const preset = $('#mt-a4-preset', body).value;
      const gap = Number($('#mt-a4-gap', body).value) || 0;
      const pageW = preset === 'photo6' ? 102 : 210;
      const pageH = preset === 'photo6' ? 152 : 297;
      const margin = 8;
      const usableW = pageW - margin * 2, usableH = pageH - margin * 2;
      const placements = [];
      let cols = 0, rows = 0;
      function grid(cw, ch) {
        let w = cw, h = ch;
        if (w > usableW || h > usableH) {
          const sc = Math.min(usableW / w, usableH / h);
          w *= sc; h *= sc;
        }
        cols = Math.max(1, Math.floor((usableW + gap) / (w + gap)));
        rows = Math.max(1, Math.floor((usableH + gap) / (h + gap)));
        const totalW = cols * w + (cols - 1) * gap;
        const totalH = rows * h + (rows - 1) * gap;
        const sx = (pageW - totalW) / 2, sy = (pageH - totalH) / 2;
        let idx = 0;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            placements.push({ x: sx + c * (w + gap), y: sy + r * (h + gap), w, h, idx: idx++ });
          }
        }
      }
      if (preset === 'card') grid(55, 85);
      else if (preset === 'photo6') {
        const val = $('#mt-a4-idphoto', body).value || '2.5x3.5';
        const [wcm, hcm] = val.split('x').map(Number);
        grid(wcm * 10, hcm * 10);
      } else if (preset === 'idcard') {
        const n = images.length ? Math.min(2, images.length) : 2;
        const w = 85.6, h = 54;
        const totalH = n * h + (n - 1) * gap;
        const sy = (pageH - totalH) / 2;
        for (let i = 0; i < n; i++) placements.push({ x: (pageW - w) / 2, y: sy + i * (h + gap), w, h, idx: i });
        cols = 1; rows = n;
      } else if (preset === 'ticket') {
        const cw = (usableW - gap) / 2, ch = (usableH - gap) / 2;
        const sx = margin, sy = margin;
        let idx = 0;
        for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
          placements.push({ x: sx + c * (cw + gap), y: sy + r * (ch + gap), w: cw, h: ch, idx: idx++ });
        }
        cols = 2; rows = 2;
      } else {
        const cw = Math.max(0.5, Number($('#mt-a4-cw', body).value) || 5.5) * 10;
        const ch = Math.max(0.5, Number($('#mt-a4-ch', body).value) || 8.5) * 10;
        grid(cw, ch);
      }
      return { placements, cols, rows, preset, gap, pageW, pageH };
    }
    function renderPreview() {
      const lay = computeLayout();
      const pw = 420, ph = Math.round(pw * lay.pageH / lay.pageW);
      previewCanvas.width = pw; previewCanvas.height = ph;
      const c = previewCanvas.getContext('2d');
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, pw, ph);
      const sc = pw / lay.pageW;
      const showCut = $('#mt-a4-cut', body).checked;
      const useContain = lay.preset === 'ticket';
      lay.placements.forEach(p => {
        const x = p.x * sc, y = p.y * sc, w = p.w * sc, h = p.h * sc;
        if (images.length) {
          const im = images[p.idx % images.length].img;
          if (useContain) drawContain(c, im, x, y, w, h); else drawCover(c, im, x, y, w, h);
        } else { c.fillStyle = '#eef2f7'; c.fillRect(x, y, w, h); }
        if (showCut) {
          c.save(); c.setLineDash([4, 3]); c.strokeStyle = 'rgba(100,116,139,.8)'; c.lineWidth = 1;
          c.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1)); c.restore();
        }
      });
      const hint = $('#mt-a4-info', body).dataset.hint || '';
      const pageLabel = lay.preset === 'photo6' ? '6 寸相纸 102×152mm' : 'A4 210×297mm';
      infoEl.textContent = `${pageLabel} · ${lay.cols} 列 × ${lay.rows} 行 · 共 ${lay.placements.length} 个排版位。${images.length ? '' : '（示意图，先选图片）'} ${hint}`;
    }
    function drawExportCanvas(pxPerMm, includeCut) {
      const lay = computeLayout();
      const c = document.createElement('canvas');
      c.width = Math.round(lay.pageW * pxPerMm); c.height = Math.round(lay.pageH * pxPerMm);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      lay.placements.forEach(p => {
        const x = p.x * pxPerMm, y = p.y * pxPerMm, w = p.w * pxPerMm, h = p.h * pxPerMm;
        const img = images[p.idx % images.length].img;
        if (lay.preset === 'ticket') drawContain(ctx, img, x, y, w, h); else drawCover(ctx, img, x, y, w, h);
        if (includeCut) {
          ctx.save(); ctx.setLineDash([8, 6]); ctx.strokeStyle = 'rgba(100,116,139,.85)'; ctx.lineWidth = Math.max(1, pxPerMm * 0.18);
          ctx.strokeRect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2)); ctx.restore();
        }
      });
      return { canvas: c, layout: lay };
    }
    $('#mt-a4-files', body).addEventListener('change', async ev => {
      const input = ev.target;
      const files = Array.from(input.files || []);
      if (!files.length) return;
      objectUrls.forEach(u => URL.revokeObjectURL(u)); objectUrls = []; images = [];
      try {
        for (const f of files) {
          try {
            const loaded = await loadImageBlob(f);
            objectUrls.push(loaded.url);
            images.push({ img: loaded.img, name: f.name });
          } catch (e) { toast(`无法读取 ${f.name}`); }
        }
      } finally {
        // 安卓系统相册返回 content:// 时，提前清空 input 会让异步读取失败；读取完成后再清空
        try { input.value = ''; } catch (_) {}
      }
      $('#mt-a4-count', body).textContent = images.length ? `已选择 ${images.length} 张` : '先选图片';
      if ($('#mt-a4-preset', body).value === 'idcard' && images.length > 2) toast('身份证排版仅使用前 2 张图片（正面 / 反面）');
      if ($('#mt-a4-preset', body).value === 'ticket' && images.length > 4) toast('票据拼图按 2×2 排列，仅使用前 4 张图片');
      renderPreview();
    });
    ['mt-a4-preset', 'mt-a4-idphoto', 'mt-a4-cut'].forEach(id => $('#' + id, body).addEventListener('change', () => { updatePresetUI(); renderPreview(); }));
    ['mt-a4-gap', 'mt-a4-cw', 'mt-a4-ch'].forEach(id => $('#' + id, body).addEventListener('input', renderPreview));
    $('#mt-a4-pdf', body).addEventListener('click', async () => {
      if (!images.length) return toast('请先选择至少一张图片');
      const btn = $('#mt-a4-pdf', body); const old = btn.textContent;
      btn.disabled = true; btn.textContent = '正在准备 PDF 工具…';
      try {
        if (!window.jspdf || !window.jspdf.jsPDF) {
          btn.textContent = '正在准备导出工具…';
          await tick();
        }
        const JPEG = await ensureJsPDF();
        btn.textContent = '生成 PDF 中…';
        const lay = computeLayout();
        const pdf = new JPEG({ unit: 'mm', format: [lay.pageW, lay.pageH], orientation: 'portrait' });
        const pxPerMm = 300 / 25.4;
        const showCut = $('#mt-a4-cut', body).checked;
        for (const p of lay.placements) {
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(p.w * pxPerMm));
          c.height = Math.max(1, Math.round(p.h * pxPerMm));
          const img = images[p.idx % images.length].img;
          if (lay.preset === 'ticket') drawContain(c.getContext('2d'), img, 0, 0, c.width, c.height);
          else drawCover(c.getContext('2d'), img, 0, 0, c.width, c.height);
          pdf.addImage(c.toDataURL('image/jpeg', 0.94), 'JPEG', p.x, p.y, p.w, p.h, undefined, 'FAST');
        }
        if (showCut) {
          pdf.setDrawColor(120, 130, 145); pdf.setLineWidth(0.15); pdf.setLineDashPattern([1.5, 1.5], 0);
          lay.placements.forEach(p => pdf.rect(p.x, p.y, p.w, p.h));
        }
        const blob = pdf.output('blob');
        downloadBlob(blob, `${lay.preset === 'photo6' ? '6inch' : 'a4'}-layout-${Date.now()}.pdf`);
        toast(lay.preset === 'photo6' ? '已导出 6 寸相纸打印 PDF' : '已导出 A4 打印 PDF');
      } catch (err) { toast(err && err.message ? err.message : 'PDF 导出失败，请重试'); }
      finally { btn.disabled = false; btn.textContent = old; }
    });
    $('#mt-a4-jpg', body).addEventListener('click', () => {
      if (!images.length) return toast('请先选择至少一张图片');
      try {
        const { canvas, layout } = drawExportCanvas(300 / 25.4, $('#mt-a4-cut', body).checked);
        const is6 = layout.preset === 'photo6';
        preview(canvas.toDataURL('image/jpeg', 0.93), {
          title: is6 ? '6 寸相纸高清排版图（300DPI）' : 'A4 高清排版图（300DPI）', hint: '长按保存图片 / 也可点击下方下载',
          fileName: `${is6 ? '6inch' : 'a4'}-layout-${Date.now()}.jpg`, alt: '高清排版图'
        });
      } catch (err) { toast('JPG 导出失败，请重试'); }
    });
    // ---------- 证件照换底色（红 / 白 / 蓝） ----------
    let a4Tab = 'layout';
    let idbgLoaded = null;   // { img, url, fileName }
    let idbgSourceCanvas = null;
    let idbgMaskCanvas = null;
    let idbgBlob = null;
    let idbgResultUrl = '';
    let idbgColor = '#ffffff';
    let idbgBusy = false;
    let selfieSegInstance = null;
    const idbgCanvas = $('#mt-a4-idbg-canvas', body);
    const idbgCtx = idbgCanvas.getContext('2d');
    const idbgStatus = $('#mt-a4-idbg-status', body);

    function switchA4Tab(tab) {
      a4Tab = tab === 'idbg' ? 'idbg' : 'layout';
      $all('[data-a4-tab]', body).forEach(b => b.classList.toggle('is-on', b.dataset.a4Tab === a4Tab));
      $('#mt-a4-layout-pane', body).classList.toggle('it-hidden', a4Tab !== 'layout');
      $('#mt-a4-idbg-pane', body).classList.toggle('it-hidden', a4Tab !== 'idbg');
    }
    $('#mt-a4-tabs', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-a4-tab]');
      if (btn) switchA4Tab(btn.dataset.a4Tab);
    });

    function resetIdbgResult() {
      idbgBlob = null; idbgMaskCanvas = null;
      if (idbgResultUrl) { URL.revokeObjectURL(idbgResultUrl); idbgResultUrl = ''; }
      $('#mt-a4-idbg-dl', body).disabled = !idbgLoaded;
      $('#mt-a4-idbg-dl', body).textContent = '直接下载原图';
      $('#mt-a4-idbg-to-layout', body).disabled = true;
    }
    function composeIdbg() {
      if (!idbgSourceCanvas || !idbgMaskCanvas) return;
      const w = idbgSourceCanvas.width, h = idbgSourceCanvas.height;
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const octx = out.getContext('2d');
      octx.fillStyle = idbgColor; octx.fillRect(0, 0, w, h);
      const fg = document.createElement('canvas'); fg.width = w; fg.height = h;
      const fctx = fg.getContext('2d');
      fctx.drawImage(idbgSourceCanvas, 0, 0, w, h);
      fctx.globalCompositeOperation = 'destination-in';
      fctx.drawImage(idbgMaskCanvas, 0, 0, w, h);
      octx.drawImage(fg, 0, 0);
      idbgCanvas.width = w; idbgCanvas.height = h;
      idbgCtx.clearRect(0, 0, w, h);
      idbgCtx.drawImage(out, 0, 0);
      $('#mt-a4-idbg-empty', body).classList.add('it-hidden');
    }
    function makeIdbgResult() {
      if (!idbgMaskCanvas || !idbgSourceCanvas) return;
      composeIdbg();
      if (idbgResultUrl) { URL.revokeObjectURL(idbgResultUrl); idbgResultUrl = ''; }
      const colorName = idbgColor === '#ffffff' ? 'white' : idbgColor === '#d92b2b' ? 'red' : 'blue';
      idbgCanvas.toBlob(blob => {
        if (!blob) { idbgStatus.textContent = '导出换底图片失败，请重试'; return; }
        idbgBlob = blob;
        idbgResultUrl = URL.createObjectURL(blob);
        $('#mt-a4-idbg-dl', body).disabled = false;
        $('#mt-a4-idbg-dl', body).textContent = '直接下载原图';
        $('#mt-a4-idbg-to-layout', body).disabled = false;
        idbgStatus.textContent = `换底完成（${colorName === 'white' ? '白底' : colorName === 'red' ? '红底' : '蓝底'}），可直接下载单张原图，或带入 6 寸相纸排版。`;
      }, 'image/jpeg', 0.95);
    }
    $('#mt-a4-idbg-file', body).addEventListener('change', async ev => {
      const input = ev.target;
      const f = input.files && input.files[0];
      if (!f) return;
      try {
        const loaded = await loadImageBlob(f);
        if (idbgLoaded) URL.revokeObjectURL(idbgLoaded.url);
        idbgLoaded = { img: loaded.img, url: loaded.url, fileName: f.name };
        resetIdbgResult();
        const iw = loaded.img.naturalWidth, ih = loaded.img.naturalHeight;
        const maxDim = 1400;
        const sc = Math.min(1, maxDim / Math.max(iw, ih));
        const w = Math.max(1, Math.round(iw * sc)), h = Math.max(1, Math.round(ih * sc));
        idbgSourceCanvas = document.createElement('canvas'); idbgSourceCanvas.width = w; idbgSourceCanvas.height = h;
        idbgSourceCanvas.getContext('2d').drawImage(loaded.img, 0, 0, w, h);
        idbgCanvas.width = w; idbgCanvas.height = h;
        idbgCtx.clearRect(0, 0, w, h); idbgCtx.drawImage(idbgSourceCanvas, 0, 0);
        $('#mt-a4-idbg-empty', body).classList.add('it-hidden');
        $('#mt-a4-idbg-name', body).textContent = `${f.name} · ${iw}×${ih}`;
        idbgStatus.textContent = '照片已选好，点「换底色」自动识别人像并换背景。';
        $('#mt-a4-idbg-dl', body).disabled = false;
      } catch (err) { toast('证件照读取失败'); }
      finally { try { input.value = ''; } catch (_) {} }
    });
    $('#mt-a4-idbg-colors', body).addEventListener('change', ev => {
      const val = ev.target && ev.target.value;
      if (val) idbgColor = val;
      if (idbgMaskCanvas) makeIdbgResult();
    });
    async function runIdbg() {
      if (!idbgLoaded) return toast('请先选择一张证件照');
      if (idbgBusy) return;
      idbgBusy = true;
      const btn = $('#mt-a4-idbg-run', body);
      const old = btn.textContent; btn.disabled = true;
      try {
        await ensureSelfieSegLib(msg => { idbgStatus.textContent = msg; });
        const Lib = window.SelfieSegmentation;
        if (!Lib) throw new Error('人像换底工具没准备好');
        if (!selfieSegInstance) {
          selfieSegInstance = new Lib({ locateFile: file => selfieBase + file });
          selfieSegInstance.setOptions({ modelSelection: 1, selfieMode: false });
        }
        idbgStatus.textContent = '正在换底色…';
        await tick();
        const results = await new Promise((resolve, reject) => {
          let settled = false;
          const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error('人像抠图超时，请重试或换一张更清晰的照片')); } }, 25000);
          selfieSegInstance.onResults(res => {
            if (!settled) { settled = true; clearTimeout(timer); resolve(res); }
          });
          Promise.resolve(selfieSegInstance.send({ image: idbgSourceCanvas })).catch(err => {
            if (!settled) { settled = true; clearTimeout(timer); reject(err); }
          });
        });
        if (!results || !results.segmentationMask) throw new Error('未能识别人像，请换一张正面清晰照片');
        const mask = results.segmentationMask;
        const mw = mask.width || idbgSourceCanvas.width, mh = mask.height || idbgSourceCanvas.height;
        idbgMaskCanvas = document.createElement('canvas');
        idbgMaskCanvas.width = idbgSourceCanvas.width; idbgMaskCanvas.height = idbgSourceCanvas.height;
        idbgMaskCanvas.getContext('2d').drawImage(mask, 0, 0, mw, mh, 0, 0, idbgMaskCanvas.width, idbgMaskCanvas.height);
        makeIdbgResult();
      } catch (err) {
        idbgStatus.textContent = '换底失败：' + (err && err.message ? err.message : '请检查网络后重试');
        toast('换底失败，请检查网络后重试');
      } finally {
        idbgBusy = false; btn.disabled = false; btn.textContent = old;
      }
    }
    $('#mt-a4-idbg-run', body).addEventListener('click', runIdbg);
    $('#mt-a4-idbg-dl', body).addEventListener('click', () => {
      if (!idbgLoaded) return toast('请先选择证件照');
      if (idbgBlob) {
        const colorName = idbgColor === '#ffffff' ? 'white' : idbgColor === '#d92b2b' ? 'red' : 'blue';
        downloadBlob(idbgBlob, `${safeName(idbgLoaded.fileName)}-idphoto-${colorName}.jpg`);
        toast('已下载换底后的证件照');
      } else {
        const f = $('#mt-a4-idbg-file', body).files && $('#mt-a4-idbg-file', body).files[0];
        if (f) downloadBlob(f, f.name || 'idphoto.jpg');
        else downloadBlob(idbgBlob || new Blob(), 'idphoto.jpg');
      }
    });
    $('#mt-a4-idbg-to-layout', body).addEventListener('click', async () => {
      if (!idbgBlob) return toast('请先点击「换底色」生成证件照');
      try {
        const loaded = await loadImageBlob(idbgBlob);
        objectUrls.forEach(u => URL.revokeObjectURL(u)); objectUrls = []; images = [];
        objectUrls.push(loaded.url);
        images.push({ img: loaded.img, name: 'idphoto.jpg' });
        $('#mt-a4-count', body).textContent = '已带入 1 张证件照';
        $('#mt-a4-preset', body).value = 'photo6';
        updatePresetUI();
        switchA4Tab('layout');
        renderPreview();
        toast('已带入「证件照（6 寸相纸）」预设，可直接导出打印');
      } catch (err) { toast('带入排版失败，请重试'); }
    });

    updatePresetUI();
    switchA4Tab('layout');
    renderPreview();
    return () => {
      objectUrls.forEach(u => URL.revokeObjectURL(u));
      if (idbgLoaded) URL.revokeObjectURL(idbgLoaded.url);
      if (idbgResultUrl) URL.revokeObjectURL(idbgResultUrl);
      if (selfieSegInstance) { try { selfieSegInstance.close(); } catch (e) {} }
    };
  }

  // ================= Tool 9: 音视频压缩 / 转格式 / 提取音频 =================
  function avFormatOptions(mode) {
    if (mode === 'video') return '<option value="mp4">MP4</option>';
    if (mode === 'audio') return '<option value="m4a">M4A</option><option value="flac">FLAC</option><option value="wav">WAV</option><option value="mp3">MP3</option>';
    return '<option value="mp3">MP3</option><option value="wav">WAV</option>';
  }
  function avMime(fmt) {
    return ({
      mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4',
      m4a: 'audio/mp4', flac: 'audio/flac'
    })[fmt] || 'application/octet-stream';
  }
  function avArgs(mode, fmt, quality, inName, outName) {
    if (mode === 'video') {
      const crf = { light: '23', medium: '28', high: '33' }[quality] || '28';
      const args = ['-y', '-i', inName];
      if (quality === 'high') args.push('-vf', 'scale=trunc(iw*0.66/2)*2:-2');
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf, '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', quality === 'high' ? '96k' : '128k', '-movflags', '+faststart', outName);
      return args;
    }
    if (mode === 'extract' || fmt === 'mp3') {
      return ['-y', '-i', inName, '-vn', '-acodec', 'libmp3lame', '-q:a', '4', outName];
    }
    if (fmt === 'wav') return ['-y', '-i', inName, '-vn', '-acodec', 'pcm_s16le', outName];
    if (fmt === 'flac') return ['-y', '-i', inName, '-vn', '-c:a', 'flac', outName];
    if (fmt === 'm4a') return ['-y', '-i', inName, '-vn', '-c:a', 'aac', '-b:a', '192k', outName];
    return ['-y', '-i', inName, outName];
  }
  function openAv(body) {
    body.innerHTML = `${localNote()}
      <div class="it-tabs mt-av-tabs" id="mt-av-tabs" role="tablist" aria-label="视频工具">
        <button type="button" class="it-tab is-on" role="tab" aria-selected="true" data-av-tab="audio">提取音频</button>
        <button type="button" class="it-tab" role="tab" aria-selected="false" data-av-tab="shot">视频截图</button>
      </div>
      <div id="mt-av-audio-pane">
        <div class="it-panel mt-warn"><strong>提取音频：</strong>导出 M4A 无损原音轨，或转成兼容性更好的 MP3。首次使用需要下载约 31MB 工具，之后会自动缓存。</div>
        <div class="it-file-row">
          <label class="it-file-btn"><input type="file" id="mt-av-file" accept="video/*,audio/*" />选择视频或音频</label>
          <span class="it-muted" id="mt-av-file-name">先选文件</span>
        </div>
        <div class="it-panel">
          <div class="it-control-grid">
            <label class="it-field"><span class="pt-label">输出音频格式</span>
              <select id="mt-av-format">
                <option value="m4a">M4A · 原音质（推荐）</option>
                <option value="mp3">MP3 · 兼容更好</option>
              </select>
            </label>
          </div>
        </div>
        <div class="pt-row">
          <button type="button" class="pt-primary" id="mt-av-run">开始提取音频</button>
          <button type="button" class="pt-secondary it-hidden" id="mt-av-cancel">取消处理</button>
        </div>
        <div class="mt-progress-wrap">
          <progress id="mt-av-progress" max="100" value="0"></progress>
          <span class="it-muted" id="mt-av-status">先选一段视频，再点「开始提取音频」</span>
          <span class="it-muted" id="mt-av-engine-state">首次使用会自动准备工具</span>
        </div>
        <div id="mt-av-result" class="it-panel it-hidden"></div>
        <div class="it-muted">只保留声音，不带画面。</div>
      </div>
      <div id="mt-av-shot-pane" class="it-hidden">
        <div class="it-panel">
          <div class="it-file-row">
            <label class="it-file-btn"><input type="file" id="mt-shot-file" accept="video/*" />选择视频</label>
            <span class="it-muted" id="mt-shot-file-name">先选视频</span>
          </div>
          <div id="mt-shot-stage" class="mt-shot-stage it-hidden">
            <video id="mt-shot-video" class="mt-shot-video" playsinline muted preload="metadata"></video>
          </div>
          <div class="mt-shot-scrub">
            <div class="mt-shot-time-row">
              <span class="pt-label">定位画面</span>
              <span class="it-muted">当前 <b id="mt-shot-time">0.00s / 0.00s</b></span>
            </div>
            <input type="range" id="mt-shot-range" min="0" max="0" step="0.01" value="0" aria-label="截图定位进度" />
            <div class="pt-row">
              <button type="button" class="pt-secondary" id="mt-shot-prev">后退 0.1 秒</button>
              <button type="button" class="pt-secondary" id="mt-shot-next">前进 0.1 秒</button>
            </div>
          </div>
          <div class="it-control-grid">
            <label class="it-field"><span class="pt-label">截图格式</span>
              <select id="mt-shot-format">
                <option value="png">PNG（无损）</option>
                <option value="jpg">JPG（高清）</option>
              </select>
            </label>
          </div>
          <div class="pt-row">
            <button type="button" class="pt-primary" id="mt-shot-grab" disabled>抓取原画帧</button>
            <button type="button" class="pt-primary" id="mt-shot-save" disabled>保存截图 (0张)</button>
            <button type="button" class="pt-secondary" id="mt-shot-studio" disabled>去修图</button>
            <button type="button" class="pt-secondary it-hidden" id="mt-shot-zip" disabled>打包 ZIP</button>
          </div>
          <span class="it-muted" id="mt-shot-status">选好视频后拖动进度条找画面，再点「抓取原画帧」，按原画质保存。</span>
        </div>
        <div id="mt-shot-list" class="mt-result-list"></div>
        <div class="it-muted">点开任意一张可预览、长按保存；多张时 iPhone 可调起系统分享，安卓和电脑逐张下载。</div>
      </div>`;

    const fileInput = $('#mt-av-file', body);
    const nameEl = $('#mt-av-file-name', body);
    const fmtSel = $('#mt-av-format', body);
    const engineStateEl = $('#mt-av-engine-state', body);
    const runBtn = $('#mt-av-run', body);
    const cancelBtn = $('#mt-av-cancel', body);
    const progressEl = $('#mt-av-progress', body);
    const statusEl = $('#mt-av-status', body);
    const resultEl = $('#mt-av-result', body);
    let file = null, busy = false, cancelled = false, outUrl = '';

    const tabBtns = $all('[data-av-tab]', body);
    function switchAvTab(tab) {
      tabBtns.forEach(btn => {
        const on = btn.dataset.avTab === tab;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      $('#mt-av-audio-pane', body).classList.toggle('it-hidden', tab !== 'audio');
      $('#mt-av-shot-pane', body).classList.toggle('it-hidden', tab !== 'shot');
    }
    tabBtns.forEach(btn => btn.addEventListener('click', () => switchAvTab(btn.dataset.avTab)));

    function setProgress(pct, text) {
      progressEl.value = Math.max(0, Math.min(100, Math.round(pct)));
      if (text != null) statusEl.textContent = text;
    }
    function cleanupOut() {
      if (outUrl) { URL.revokeObjectURL(outUrl); outUrl = ''; }
      resultEl.classList.add('it-hidden'); resultEl.innerHTML = '';
    }
    async function loadEngine() {
      if (ffmpegState.loaded && ffmpegState.instance) {
        if (engineStateEl) engineStateEl.textContent = '工具已准备好，直接开始';
        return ffmpegState.instance;
      }
      if (engineStateEl) engineStateEl.textContent = '正在准备工具…';
      runBtn.textContent = '正在准备工具…';
      setProgress(0, '首次使用正在准备工具（约 31 MB，之后自动缓存）…');
      try {
        const ff = await getFFmpeg(info => {
          const status = info && info.status;
          if (status === 'retry') {
            setProgress(info.percent, `下载中断，正在重试（${info.file}，第 ${info.attempt} 次）… ${info.percent}%`);
            return;
          }
          const label = status === 'cache' || info.allCached ? '正在读取本地缓存工具' : '首次使用正在下载工具（约 31 MB，之后自动缓存）';
          setProgress(info.percent, `${label}… ${info.percent}%（${fmtBytes(info.loaded)} / ${fmtBytes(info.total)}）`);
        });
        if (engineStateEl) engineStateEl.textContent = '工具已准备好';
        setProgress(0, '工具准备好了，继续提取音频…');
        return ff;
      } catch (err) {
        if (engineStateEl) engineStateEl.textContent = '工具没准备好，可以重试';
        setProgress(0, `工具加载失败，请检查网络后重试：${err && err.message ? err.message : '请检查网络'}`);
        toast('工具没准备好，请检查网络后重试');
        throw err;
      } finally {
        runBtn.textContent = '开始提取音频';
      }
    }
    fileInput.addEventListener('change', ev => {
      file = (ev.target.files && ev.target.files[0]) || null;
      nameEl.textContent = file ? `${file.name} · ${fmtBytes(file.size)}` : '先选文件';
      cleanupOut(); cancelled = false;
      setProgress(0, file ? '文件已选好，点「开始提取音频」' : '先选一段视频');
      ev.target.value = '';
    });
    cancelBtn.addEventListener('click', () => {
      if (!busy) return;
      cancelled = true;
      resetFFmpeg();
      if (engineStateEl) engineStateEl.textContent = '首次使用会自动准备工具';
      runBtn.disabled = false; runBtn.textContent = '开始提取音频'; cancelBtn.classList.add('it-hidden');
      busy = false;
      setProgress(0, '已取消处理，可点击「开始提取音频」重试');
    });
    async function runAv() {
      if (!file) return toast('请先选择直拍 / 视频文件');
      if (busy) return;
      busy = true; cancelled = false;
      runBtn.disabled = true; cancelBtn.classList.remove('it-hidden');
      cleanupOut();
      let ff;
      try { ff = await loadEngine(); }
      catch (err) { busy = false; runBtn.disabled = false; cancelBtn.classList.add('it-hidden'); return; }
      const fmt = fmtSel.value === 'mp3' ? 'mp3' : 'm4a';
      const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/);
      const inExt = (extMatch && extMatch[1].toLowerCase()) || (file.type.startsWith('audio/') ? 'mp3' : 'mp4');
      const inName = `input.${inExt}`;
      const outName = `output.${fmt}`;
      ffmpegState.onProgress = e => {
        if (cancelled) return;
        const pct = Math.max(0, Math.min(100, Math.round((e && Number(e.progress) || 0) * 100)));
        setProgress(pct, `提取中… ${pct}%`);
      };
      ffmpegState.onLog = e => { if (!cancelled && e && typeof e.message === 'string' && e.message.length < 120) ffmpegState._lastLog = e.message; };
      try {
        setProgress(0, '正在读取文件…');
        await ff.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
        if (cancelled) throw new Error('cancelled');
        let code;
        if (fmt === 'mp3') {
          setProgress(0, '正在轻转码为 MP3…');
          code = await ff.exec(['-y', '-i', inName, '-vn', '-c:a', 'libmp3lame', '-q:a', '4', outName]);
        } else {
          setProgress(0, '正在无损快速复制原音轨…');
          code = await ff.exec(['-y', '-i', inName, '-vn', '-c:a', 'copy', outName]);
          if (code !== 0 && !cancelled) {
            setProgress(0, '原音轨不支持直接复制，改为轻转码 AAC…');
            code = await ff.exec(['-y', '-i', inName, '-vn', '-c:a', 'aac', '-b:a', '192k', outName]);
          }
        }
        if (cancelled) return;
        if (code !== 0) throw new Error(`音频提取失败（退出码 ${code}）`);
        const data = await ff.readFile(outName);
        const blob = new Blob([data], { type: avMime(fmt) });
        await ff.deleteFile(inName).catch(() => {});
        await ff.deleteFile(outName).catch(() => {});
        if (outUrl) URL.revokeObjectURL(outUrl);
        outUrl = URL.createObjectURL(blob);
        const downloadName = `${safeName(file.name)}-audio.${fmt}`;
        setProgress(100, `提取完成 · ${fmtBytes(blob.size)}（原文件 ${fmtBytes(file.size)}）`);
        resultEl.classList.remove('it-hidden');
        resultEl.innerHTML = `<div class="pt-label">提取完成 · ${fmtBytes(blob.size)} · 输出 ${esc(fmt.toUpperCase())}</div>
          <audio class="mt-media-preview" controls src="${outUrl}"></audio>
          <div class="pt-row"><button type="button" class="pt-primary" id="mt-av-download">下载 ${esc(downloadName)}</button><button type="button" class="pt-secondary" id="mt-av-retry">重新提取</button></div>`;
        $('#mt-av-download', body).addEventListener('click', () => downloadBlob(blob, downloadName));
        $('#mt-av-retry', body).addEventListener('click', () => runAv());
      } catch (err) {
        if (cancelled || (err && err.message === 'cancelled')) return;
        setProgress(0, `提取失败：${err && err.message ? err.message : '请重试'}`);
        toast('提取失败，可点击「开始提取音频」重试');
      } finally {
        busy = false;
        runBtn.disabled = false;
        cancelBtn.classList.add('it-hidden');
      }
    }
    runBtn.addEventListener('click', runAv);

    // 视频截图：纯本地处理，不上传
    const shotFileInput = $('#mt-shot-file', body);
    const shotNameEl = $('#mt-shot-file-name', body);
    const shotStage = $('#mt-shot-stage', body);
    const shotVideo = $('#mt-shot-video', body);
    const shotRange = $('#mt-shot-range', body);
    const shotTimeEl = $('#mt-shot-time', body);
    const shotPrev = $('#mt-shot-prev', body);
    const shotNext = $('#mt-shot-next', body);
    const shotFmt = $('#mt-shot-format', body);
    const shotGrab = $('#mt-shot-grab', body);
    const shotSave = $('#mt-shot-save', body);
    const shotStudio = $('#mt-shot-studio', body);
    const shotZip = $('#mt-shot-zip', body);
    const shotStatus = $('#mt-shot-status', body);
    const shotList = $('#mt-shot-list', body);
    let shotFile = null, shotUrl = '', shotResults = [], shotScrubTimer = null, pendingShotSeek = null, shotBusy = false;

    function fmtShotTime(t) { return (isFinite(t) ? Math.max(0, t) : 0).toFixed(2) + 's'; }
    function updateShotTime(t) {
      const dur = isFinite(shotVideo.duration) && shotVideo.duration > 0 ? shotVideo.duration : 0;
      shotTimeEl.textContent = `${fmtShotTime(t)} / ${fmtShotTime(dur)}`;
    }
    function cancelPendingShotSeek() {
      if (pendingShotSeek) {
        clearTimeout(pendingShotSeek.timer);
        shotVideo.removeEventListener('seeked', pendingShotSeek.onSeeked);
        shotVideo.removeEventListener('error', pendingShotSeek.onError);
        try { pendingShotSeek.resolve(null); } catch (e) {}
        pendingShotSeek = null;
      }
    }
    function waitShotFrame() {
      return new Promise((resolve, reject) => {
        if (shotVideo.readyState >= 2 && shotVideo.videoWidth) return resolve();
        let done = false;
        const cleanup = () => {
          clearTimeout(timer);
          shotVideo.removeEventListener('loadeddata', onReady);
          shotVideo.removeEventListener('canplay', onReady);
          shotVideo.removeEventListener('error', onError);
        };
        const onReady = () => { if (done) return; done = true; cleanup(); resolve(); };
        const onError = () => { if (done) return; done = true; cleanup(); reject(new Error('这个视频打不开，换一个试试')); };
        const timer = setTimeout(() => { if (done) return; done = true; cleanup(); reject(new Error('画面加载超时，请再试一次')); }, 8000);
        shotVideo.addEventListener('loadeddata', onReady);
        shotVideo.addEventListener('canplay', onReady);
        shotVideo.addEventListener('error', onError);
      });
    }
    function seekToShotTime(t) {
      return new Promise((resolve, reject) => {
        if (!shotVideo.src) return reject(new Error('请先选择视频'));
        const dur = isFinite(shotVideo.duration) && shotVideo.duration > 0 ? shotVideo.duration : 0;
        const target = Math.min(Math.max(0, Number(t) || 0), Math.max(0, dur - 0.001));
        shotRange.value = String(target);
        updateShotTime(target);
        cancelPendingShotSeek();
        if (Math.abs(shotVideo.currentTime - target) < 0.0005) {
          if (shotVideo.readyState >= 2) return resolve(shotVideo.currentTime);
          waitShotFrame().then(() => resolve(shotVideo.currentTime)).catch(reject);
          return;
        }
        const waiter = { resolve, reject, timer: null, onSeeked: null, onError: null };
        const cleanup = () => {
          clearTimeout(waiter.timer);
          shotVideo.removeEventListener('seeked', waiter.onSeeked);
          shotVideo.removeEventListener('error', waiter.onError);
          if (pendingShotSeek === waiter) pendingShotSeek = null;
        };
        waiter.onSeeked = () => {
          cleanup();
          if (shotVideo.readyState >= 2) { updateShotTime(shotVideo.currentTime); resolve(shotVideo.currentTime); }
          else reject(new Error('画面还没加载好，请再试一次'));
        };
        waiter.onError = () => { cleanup(); reject(new Error('这一帧定位不了，换个视频试试')); };
        waiter.timer = setTimeout(() => { cleanup(); reject(new Error('定位画面超时，请再试一次')); }, 7000);
        pendingShotSeek = waiter;
        shotVideo.addEventListener('seeked', waiter.onSeeked);
        shotVideo.addEventListener('error', waiter.onError);
        try { shotVideo.currentTime = target; }
        catch (err) { cleanup(); reject(err); }
      });
    }
    function scheduleShotSeek(t) {
      updateShotTime(t);
      clearTimeout(shotScrubTimer);
      shotScrubTimer = setTimeout(() => {
        seekToShotTime(t).catch(err => { if (err && err.message) shotStatus.textContent = '定位画面失败：' + err.message; });
      }, 30);
    }
    function updateShotButtons() {
      const n = shotResults.length;
      shotSave.disabled = !n;
      shotSave.textContent = n ? `保存截图 (${n}张)` : '保存截图 (0张)';
      if (shotStudio) { shotStudio.disabled = !n; shotStudio.textContent = n > 1 ? `带 ${n} 张去修图` : '去修图'; }
      shotZip.disabled = n < 2;
      shotZip.classList.toggle('it-hidden', n < 2);
    }
    function revokeShotResults() {
      shotResults.forEach(r => { if (r.url) URL.revokeObjectURL(r.url); });
      shotResults = [];
      shotList.innerHTML = '';
      updateShotButtons();
    }
    function renderShotResults() {
      shotList.innerHTML = shotResults.map((r, i) => `<button type="button" class="mt-result-item" data-shot-result="${i}">
        <img src="${r.url}" alt="视频截图 ${i + 1}" />
        <span class="mt-result-main">
          <strong>第 ${i + 1} 张 · ${fmtShotTime(r.time)} · ${r.width}×${r.height}</strong>
          <span class="it-muted">${esc(r.format)} · ${fmtBytes(r.blob.size)} · ${esc(r.fileName)}</span>
        </span>
        <span class="mt-result-badge">预览 / 长按保存</span>
      </button>`).join('');
    }
    function waitShotMetadata() {
      return new Promise((resolve, reject) => {
        if (shotVideo.readyState >= 1 && shotVideo.videoWidth) return resolve();
        let done = false;
        const cleanup = () => {
          clearTimeout(timer);
          shotVideo.removeEventListener('loadedmetadata', onReady);
          shotVideo.removeEventListener('loadeddata', onReady);
          shotVideo.removeEventListener('error', onError);
        };
        const onReady = () => { if (done) return; done = true; cleanup(); resolve(); };
        const onError = () => { if (done) return; done = true; cleanup(); reject(new Error('视频读取失败，换一个试试')); };
        const timer = setTimeout(() => { if (done) return; done = true; cleanup(); reject(new Error('读取视频超时，换一个试试')); }, 10000);
        shotVideo.addEventListener('loadedmetadata', onReady);
        shotVideo.addEventListener('loadeddata', onReady);
        shotVideo.addEventListener('error', onError);
      });
    }
    shotFileInput.addEventListener('change', async ev => {
      const f = (ev.target.files && ev.target.files[0]) || null;
      ev.target.value = '';
      clearTimeout(shotScrubTimer);
      cancelPendingShotSeek();
      revokeShotResults();
      shotVideo.pause();
      if (shotUrl) { URL.revokeObjectURL(shotUrl); shotUrl = ''; }
      shotFile = f || null;
      shotGrab.disabled = true;
      shotStage.classList.add('it-hidden');
      shotVideo.removeAttribute('src');
      try { shotVideo.load(); } catch (e) {}
      shotRange.max = '0'; shotRange.value = '0'; updateShotTime(0);
      if (!f) { shotNameEl.textContent = '先选视频'; shotStatus.textContent = '先选一段视频'; return; }
      shotNameEl.textContent = `${f.name} · ${fmtBytes(f.size)}`;
      shotStatus.textContent = '正在读取视频信息…';
      shotUrl = URL.createObjectURL(f);
      shotVideo.src = shotUrl;
      shotStage.classList.remove('it-hidden');
      try {
        shotVideo.load();
        await waitShotMetadata();
        const dur = isFinite(shotVideo.duration) && shotVideo.duration > 0 ? shotVideo.duration : 0;
        shotRange.max = String(Math.max(0, dur - 0.001));
        shotRange.value = '0';
        updateShotTime(0);
        await waitShotFrame().catch(() => {});
        try { await seekToShotTime(0); } catch (e) {}
        shotGrab.disabled = false;
        shotStatus.textContent = `已读取 ${shotVideo.videoWidth}×${shotVideo.videoHeight} · ${fmtShotTime(dur)}，拖动进度条定位后点「抓取原画帧」`;
      } catch (err) {
        shotStatus.textContent = `视频读取失败：${err && err.message ? err.message : '请更换视频格式'}`;
        toast('视频读取失败，请更换格式后重试');
      }
    });
    shotRange.addEventListener('input', () => { shotVideo.pause(); scheduleShotSeek(Number(shotRange.value)); });
    shotRange.addEventListener('change', () => {
      shotVideo.pause();
      clearTimeout(shotScrubTimer);
      seekToShotTime(Number(shotRange.value)).catch(err => { if (err && err.message) shotStatus.textContent = '定位画面失败：' + err.message; });
    });
    function stepShot(delta) {
      if (!shotFile) return toast('请先选择本地视频');
      shotVideo.pause();
      clearTimeout(shotScrubTimer);
      const cur = Number(shotRange.value) || 0;
      const max = Number(shotRange.max) || 0;
      const target = Math.min(Math.max(0, cur + delta), max);
      updateShotTime(target);
      seekToShotTime(target).catch(err => { if (err && err.message) shotStatus.textContent = '定位画面失败：' + err.message; });
    }
    shotPrev.addEventListener('click', () => stepShot(-0.1));
    shotNext.addEventListener('click', () => stepShot(0.1));
    shotGrab.addEventListener('click', async () => {
      if (!shotFile) return toast('请先选择本地视频');
      if (shotBusy) return;
      shotBusy = true;
      const old = shotGrab.textContent;
      shotGrab.disabled = true; shotGrab.textContent = '正在抓取原画帧…';
      try {
        const target = Math.max(0, Number(shotRange.value) || 0);
        await seekToShotTime(target);
        if (!shotVideo.videoWidth || !shotVideo.videoHeight) throw new Error('视频画面尚未就绪，请稍后再试');
        const w = shotVideo.videoWidth, h = shotVideo.videoHeight;
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('当前浏览器不支持此功能');
        ctx.drawImage(shotVideo, 0, 0, w, h);
        const fmt = shotFmt.value === 'png' ? 'png' : 'jpg';
        const mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
        const blob = await canvasToBlob(canvas, mime, fmt === 'jpg' ? 0.95 : undefined);
        const stamp = String(Math.round(shotVideo.currentTime * 1000)).padStart(6, '0');
        const fileName = `${safeName(shotFile.name)}-${String(shotResults.length + 1).padStart(2, '0')}-${stamp}ms.${fmt}`;
        shotResults.push({
          blob, url: URL.createObjectURL(blob), fileName,
          width: w, height: h, time: shotVideo.currentTime, format: fmt.toUpperCase()
        });
        renderShotResults(); updateShotButtons();
        shotStatus.textContent = `已抓取第 ${shotResults.length} 张：${w}×${h} 原生分辨率 · ${fmtBytes(blob.size)}（${fmt.toUpperCase()}）`;
        toast(`已抓取原画帧 ${w}×${h}`);
      } catch (err) {
        shotStatus.textContent = `抓帧失败：${err && err.message ? err.message : '请重试'}`;
        toast(err && err.message ? err.message : '抓帧失败，请重试');
      } finally {
        shotBusy = false; shotGrab.disabled = !shotFile; shotGrab.textContent = old;
      }
    });
    shotList.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-shot-result]');
      if (!btn) return;
      const r = shotResults[Number(btn.dataset.shotResult)];
      if (!r) return;
      preview(r.url, {
        title: `视频截图预览 · ${r.width}×${r.height}`,
        hint: '长按图片保存 / 也可点击下方按钮下载原图',
        fileName: r.fileName,
        alt: '视频截图'
      });
    });
    shotSave.addEventListener('click', async () => {
      if (!shotResults.length) return toast('请先点击「抓取原画帧」');
      const items = shotResults.map(r => ({ blob: r.blob, url: r.url, fileName: r.fileName }));
      if (typeof window.onerlandSaveAllImages === 'function') {
        await window.onerlandSaveAllImages(items, { title: '视频截图', prefix: 'frame' });
      } else {
        items.forEach(it => { downloadBlob(it.blob, it.fileName); });
        if (items.length === 1) preview(items[0].url, { title: '视频截图预览', hint: '长按图片保存', fileName: items[0].fileName, alt: '视频截图' });
      }
    });
    if (shotStudio) shotStudio.addEventListener('click', () => {
      if (!shotResults.length) return toast('请先点击「抓取原画帧」');
      if (typeof window.openPhotoStudioWithFiles !== 'function') return toast('现场修图还没准备好，请稍后重试');
      if (typeof window.PhotoStudio !== 'undefined' && !PhotoStudio.isAdminAllowed()) return toast('现场修图内测中，暂未开放');
      const files = shotResults.map(r => new File([r.blob], r.fileName, { type: r.blob.type || 'image/png' }));
      window.openPhotoStudioWithFiles(files);
    });
    shotZip.addEventListener('click', async () => {
      if (shotResults.length < 2) return toast('单张结果已直接保存，无需打包 ZIP');
      const old = shotZip.textContent;
      shotZip.disabled = true; shotZip.textContent = '打包中…';
      try {
        const JSZip = await loadJSZip();
        const zip = new JSZip();
        shotResults.forEach(r => zip.file(r.fileName, r.blob));
        const blob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(blob, `video-frames-${Date.now()}.zip`);
        toast('已生成截图 ZIP');
      } catch (err) { toast(err && err.message ? err.message : '打包失败'); }
      finally { shotZip.textContent = old; updateShotButtons(); }
    });
    updateShotButtons();
    return () => {
      if (busy) { cancelled = true; resetFFmpeg(); }
      if (outUrl) URL.revokeObjectURL(outUrl);
      clearTimeout(shotScrubTimer);
      cancelPendingShotSeek();
      try { shotVideo.pause(); shotVideo.removeAttribute('src'); shotVideo.load(); } catch (e) {}
      if (shotUrl) URL.revokeObjectURL(shotUrl);
      revokeShotResults();
    };
  }

  // ================= Tool 10: Live 图 / GIF 动图 =================
  function buildMotionPhotoJpeg(coverBytes, mp4Bytes) {
    const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>` +
      `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
      `<rdf:Description rdf:about="" xmlns:GCamera="http://ns.google.com/photos/1.0/camera/">` +
      `<GCamera:MicroVideo>1</GCamera:MicroVideo><GCamera:MicroVideoVersion>1</GCamera:MicroVideoVersion>` +
      `<GCamera:MicroVideoOffset>${mp4Bytes.length}</GCamera:MicroVideoOffset>` +
      `<GCamera:MicroVideoPresentationTimestampUs>0</GCamera:MicroVideoPresentationTimestampUs>` +
      `</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
    const xmpBytes = new TextEncoder().encode(xmp);
    const header = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\u0000');
    const payloadLen = header.length + xmpBytes.length;
    const app1 = new Uint8Array(4 + payloadLen);
    app1[0] = 0xFF; app1[1] = 0xE1;
    app1[2] = ((payloadLen + 2) >> 8) & 0xFF;
    app1[3] = (payloadLen + 2) & 0xFF;
    app1.set(header, 4); app1.set(xmpBytes, 4 + header.length);
    const cover = coverBytes instanceof Uint8Array ? coverBytes : new Uint8Array(coverBytes);
    const mp4 = mp4Bytes instanceof Uint8Array ? mp4Bytes : new Uint8Array(mp4Bytes);
    const out = new Uint8Array(cover.length + app1.length + mp4.length);
    out.set(cover.subarray(0, 2), 0);
    out.set(app1, 2);
    out.set(cover.subarray(2), 2 + app1.length);
    out.set(mp4, 2 + app1.length + cover.length - 2);
    return out;
  }
  function centerCropRect(vw, vh, ar) {
    if (!(ar > 0) || !vw || !vh) return { sx: 0, sy: 0, sw: vw, sh: vh };
    let sw = vw, sh = vw / ar;
    if (sh > vh) { sh = vh; sw = vh * ar; }
    return { sx: Math.max(0, (vw - sw) / 2), sy: Math.max(0, (vh - sh) / 2), sw, sh };
  }
  function drawGifSubtitle(ctx, w, h, text) {
    const t = String(text || '').trim();
    if (!t) return;
    ctx.save();
    const fontPx = Math.max(16, Math.round(w * 0.075));
    const barH = Math.round(fontPx * 1.75);
    ctx.fillStyle = 'rgba(15,23,42,.72)';
    ctx.fillRect(0, h - barH, w, barH);
    ctx.font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let s = t;
    while (ctx.measureText(s).width > w * 0.92 && s.length > 1) s = s.slice(0, -1);
    ctx.fillText(s, w / 2, h - barH / 2 + 1);
    ctx.restore();
  }
  function loadVideoFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.setAttribute('playsinline', '');
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; URL.revokeObjectURL(url); reject(new Error('视频读取超时')); } }, 12000);
      v.onloadedmetadata = () => { if (settled) return; settled = true; clearTimeout(timer); resolve({ video: v, url }); };
      v.onerror = () => { if (settled) return; settled = true; clearTimeout(timer); URL.revokeObjectURL(url); reject(new Error('视频读取失败')); };
      v.src = url;
      try { v.load(); } catch (e) {}
    });
  }
  function seekVideo(video, t) {
    return new Promise(resolve => {
      let done = false;
      const finish = () => { if (done) return; done = true; video.removeEventListener('seeked', finish); resolve(); };
      video.addEventListener('seeked', finish);
      try { video.currentTime = Math.max(0, Math.min(Math.max(0, video.duration - 0.03), t)); } catch (e) { finish(); }
      setTimeout(finish, 1500);
    });
  }
  async function captureGifFrames(files, opts, onProgress) {
    const frames = [];
    const sub = opts.subtitle || '';
    const fps = opts.fps || 8;
    if (files.length && (files[0].type || '').startsWith('video/')) {
      const { video, url } = await loadVideoFile(files[0]);
      try {
        const durTotal = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 3;
        const start = Math.max(0, Math.min(Number(opts.start) || 0, Math.max(0, durTotal - 0.2)));
        const take = Math.max(0.2, Math.min(Number(opts.duration) || 3, Math.max(0.2, durTotal - start)));
        const frameCount = Math.min(80, Math.max(1, Math.floor(take * fps)));
        const crop = (opts.crop && opts.crop.w) ? { sx: opts.crop.x, sy: opts.crop.y, sw: opts.crop.w, sh: opts.crop.h } : centerCropRect(video.videoWidth || 320, video.videoHeight || 240, Number(opts.aspect) || 0);
        const w = Math.max(2, Math.min(480, Math.round(crop.sw)));
        const h = Math.max(2, Math.round(w * crop.sh / Math.max(1, crop.sw)));
        for (let i = 0; i < frameCount; i++) {
          await seekVideo(video, start + i / fps);
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const cx = c.getContext('2d');
          cx.fillStyle = '#0f172a'; cx.fillRect(0, 0, w, h);
          cx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
          drawGifSubtitle(cx, w, h, sub);
          frames.push(c);
          if (onProgress) onProgress((i + 1) / frameCount);
          await tick();
        }
      } finally { URL.revokeObjectURL(url); }
    } else {
      const imgs = [];
      for (const f of files) {
        if (!(f.type || '').startsWith('image/')) continue;
        try {
          const loaded = await loadImageBlob(f);
          imgs.push({ img: loaded.img, url: loaded.url });
        } catch (e) { toast(`无法读取 ${f.name}`); }
      }
      if (!imgs.length) throw new Error('请选择视频或至少一张连拍图片');
      try {
        const first = imgs[0].img;
        const crop = centerCropRect(first.naturalWidth || 320, first.naturalHeight || 240, Number(opts.aspect) || 0);
        const w = Math.max(2, Math.min(480, Math.round(crop.sw)));
        const h = Math.max(2, Math.round(w * crop.sh / Math.max(1, crop.sw)));
        const maxFrames = Math.min(120, imgs.length);
        for (let i = 0; i < maxFrames; i++) {
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const cx = c.getContext('2d');
          cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, w, h);
          const im = imgs[i].img;
          if (Number(opts.aspect) > 0) {
            const cr = centerCropRect(im.naturalWidth, im.naturalHeight, Number(opts.aspect));
            cx.drawImage(im, cr.sx, cr.sy, cr.sw, cr.sh, 0, 0, w, h);
          } else {
            const ir = im.naturalWidth / im.naturalHeight, tr = w / h;
            let dw = w, dh = h;
            if (ir > tr) dh = w / ir; else dw = h * ir;
            cx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
          }
          drawGifSubtitle(cx, w, h, sub);
          frames.push(c);
          if (onProgress) onProgress((i + 1) / maxFrames);
          await tick();
        }
      } finally { imgs.forEach(x => URL.revokeObjectURL(x.url)); }
    }
    return frames;
  }
  async function encodeGifFrames(frames, fps, maxBytes, onProgress) {
    const lib = await ensureGif();
    let scale = 1, quality = 10;
    let lastBlob = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const w = Math.max(1, Math.round(frames[0].width * scale));
      const h = Math.max(1, Math.round(frames[0].height * scale));
      const blob = await new Promise((resolve, reject) => {
        try {
          const gif = new lib.GIF({ workers: 2, quality, width: w, height: h, workerScript: lib.workerUrl, repeat: 0 });
          frames.forEach(f => {
            const c = document.createElement('canvas'); c.width = w; c.height = h;
            c.getContext('2d').drawImage(f, 0, 0, w, h);
            gif.addFrame(c, { delay: Math.max(20, Math.round(1000 / fps)), copy: true });
          });
          gif.on('progress', p => { if (onProgress) onProgress(p); });
          gif.on('finished', blobOut => resolve(blobOut));
          gif.on('abort', () => reject(new Error('GIF 编码已中止')));
          gif.render();
        } catch (e) { reject(e); }
      });
      lastBlob = blob;
      if (!maxBytes || blob.size <= maxBytes || attempt === 3) return blob;
      scale *= 0.78; quality = Math.min(30, quality + 8);
    }
    return lastBlob;
  }
  function captureVideoCoverBlob(file, opts) {
    opts = opts || {};
    const startAt = Math.max(0, Number(opts.start) || 0);
    const aspect = Number(opts.aspect) || 0;
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
      let settled = false;
      let timer = 0;
      let wakeTimer = 0;
      const cleanup = () => {
        clearTimeout(timer); clearTimeout(wakeTimer);
        v.onloadedmetadata = null; v.onloadeddata = null; v.oncanplay = null; v.onseeked = null; v.onerror = null;
        try { v.pause(); } catch (e) {}
        try { v.removeAttribute('src'); v.load(); } catch (e) {}
        URL.revokeObjectURL(url);
      };
      const finish = (ok, val) => {
        if (settled) return; settled = true;
        cleanup();
        if (ok) resolve(val); else reject(new Error(val));
      };
      const fail = msg => finish(false, msg);
      const drawFrame = () => {
        if (settled) return;
        if (v.readyState < 2 || !v.videoWidth || !v.videoHeight) { fail('视频尚未准备就绪，请换一个短视频重试'); return; }
        try {
          const vw = v.videoWidth, vh = v.videoHeight;
          const crop = (opts.crop && opts.crop.w) ? { sx: opts.crop.x, sy: opts.crop.y, sw: opts.crop.w, sh: opts.crop.h } : centerCropRect(vw, vh, aspect);
          const w = Math.max(2, Math.round(crop.sw / 2) * 2), h = Math.max(2, Math.round(crop.sh / 2) * 2);
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const cx = c.getContext('2d');
          cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, w, h);
          cx.drawImage(v, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
          c.toBlob(blob => {
            if (blob && blob.size) finish(true, blob);
            else fail('封面生成失败，请换一段视频试试');
          }, 'image/jpeg', 0.94);
        } catch (e) { fail('封面帧绘制失败：' + (e && e.message ? e.message : '未知错误')); }
      };
      const seekAndDraw = () => {
        if (settled) return;
        const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : startAt;
        const seekTo = Math.max(0, Math.min(startAt, Math.max(0, dur - 0.05)));
        if (seekTo <= 0 && v.readyState >= 2) { drawFrame(); return; }
        let seekDone = false;
        const onSeeked = () => {
          if (seekDone || settled) return; seekDone = true;
          v.removeEventListener('seeked', onSeeked);
          drawFrame();
        };
        v.addEventListener('seeked', onSeeked);
        try { v.currentTime = seekTo; } catch (e) { fail('跳转封面帧失败：' + (e && e.message ? e.message : '未知错误')); }
      };
      const wakeDecoder = () => {
        if (settled) return;
        if (v.readyState >= 2) { seekAndDraw(); return; }
        try {
          const p = v.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (e) {}
        wakeTimer = setTimeout(() => {
          if (settled) return;
          try { v.pause(); } catch (e) {}
          if (v.readyState >= 2) { seekAndDraw(); return; }
          const onReady = () => {
            if (settled) return;
            v.removeEventListener('loadeddata', onReady); v.removeEventListener('canplay', onReady);
            seekAndDraw();
          };
          v.addEventListener('loadeddata', onReady); v.addEventListener('canplay', onReady);
          wakeTimer = setTimeout(() => {
            if (settled) return;
            v.removeEventListener('loadeddata', onReady); v.removeEventListener('canplay', onReady);
            if (v.readyState >= 2) seekAndDraw(); else fail('视频尚未准备就绪，请换一个短视频重试');
          }, 1200);
        }, 180);
      };
      timer = setTimeout(() => fail('读取视频超时，请换一个 3–5 秒短视频重试'), 12000);
      v.onerror = () => fail('这个视频打不开，换一个试试');
      v.onloadedmetadata = () => {
        if (settled) return;
        if (!v.videoWidth || !v.videoHeight) { fail('无法读取视频宽高（视频可能已损坏）'); return; }
        if (v.readyState >= 2) { seekAndDraw(); return; }
        const onReady = () => {
          if (settled) return;
          v.removeEventListener('loadeddata', onReady); v.removeEventListener('canplay', onReady);
          if (v.readyState >= 2) seekAndDraw(); else wakeDecoder();
        };
        v.addEventListener('loadeddata', onReady); v.addEventListener('canplay', onReady);
      };
      v.src = url;
      try { v.load(); } catch (e) {}
    });
  }
// ===== iPhone 实况照片配对元数据（JPG MakerNote + MOV content.identifier + still-image-time 轨）=====
  const LP_STILL_KEY = 'com.apple.quicktime.still-image-time';
  const LP_STILL_DATATYPE = 0x41;
  const lpEnc = new TextEncoder();
  const lpDec = new TextDecoder();
  function lpCat() {
    let total = 0; for (let i = 0; i < arguments.length; i++) total += arguments[i].length;
    const out = new Uint8Array(total); let off = 0;
    for (let i = 0; i < arguments.length; i++) { out.set(arguments[i], off); off += arguments[i].length; }
    return out;
  }
  function lpU8() { return Uint8Array.from(arguments); }
  function lpU16(n) { return new Uint8Array([(n >>> 8) & 255, n & 255]); }
  function lpU32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; }
  function lpI32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n | 0); return b; }
  function lpAscii(s) { return lpEnc.encode(String(s)); }
  function lpBox(type, ...parts) { const body = lpCat(...parts); return lpCat(lpU32(body.length + 8), lpAscii(type), body); }
  function lpFullBox(type, version, flags, ...parts) { return lpBox(type, lpU32((((version & 255) << 24) | (flags & 0xffffff)) >>> 0), ...parts); }
  function lpView(bytes) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  function lpReadBoxes(bytes, start, end) {
    start = start == null ? 0 : start; end = end == null ? bytes.length : end;
    const view = lpView(bytes); const out = []; let off = start;
    while (off + 8 <= end) {
      let size = view.getUint32(off);
      const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
      let header = 8;
      if (size === 1) { size = Number(view.getBigUint64(off + 8)); header = 16; }
      else if (size === 0) size = end - off;
      if (size < 8 || off + size > end) break;
      out.push({ type, start: off, end: off + size, payloadStart: off + header });
      off += size;
    }
    return out;
  }
  function lpChildren(bytes, b) { return lpReadBoxes(bytes, b.payloadStart, b.end); }
  function lpChildOf(bytes, b, type) { return lpChildren(bytes, b).find(x => x.type === type) || null; }
  function lpReadMvhd(bytes, moov) {
    const b = lpChildOf(bytes, moov, 'mvhd'); if (!b) return null;
    const view = lpView(bytes); const p = b.payloadStart; const v = bytes[p]; let creation, timescale, duration;
    if (v === 1) { creation = Number(view.getBigUint64(p + 4)); timescale = view.getUint32(p + 20); duration = Number(view.getBigUint64(p + 24)); }
    else { creation = view.getUint32(p + 4); timescale = view.getUint32(p + 12); duration = view.getUint32(p + 16); }
    return { version: v, creation, timescale, duration, nextTrackId: view.getUint32(b.end - 4) };
  }
  function lpReadTrak(bytes, trak) {
    const view = lpView(bytes); const kids = lpChildren(bytes, trak);
    const tkhd = kids.find(b => b.type === 'tkhd'); const mdia = kids.find(b => b.type === 'mdia');
    if (!tkhd || !mdia) return null;
    const hdlr = lpChildOf(bytes, mdia, 'hdlr'); if (!hdlr) return null;
    const p = tkhd.payloadStart; const v = bytes[p];
    const mdhd = lpChildOf(bytes, mdia, 'mdhd');
    let mediaTimescale = 0;
    if (mdhd) mediaTimescale = view.getUint32(mdhd.payloadStart + (bytes[mdhd.payloadStart] === 1 ? 20 : 12));
    const minf = lpChildOf(bytes, mdia, 'minf'); const stbl = minf ? lpChildOf(bytes, minf, 'stbl') : null;
    const stts = stbl ? lpChildOf(bytes, stbl, 'stts') : null;
    let firstDelta = 0;
    if (stts && stts.payloadStart + 16 <= stts.end && view.getUint32(stts.payloadStart + 4) > 0) {
      firstDelta = view.getUint32(stts.payloadStart + 12);
    }
    return {
      trackId: view.getUint32(p + (v === 1 ? 20 : 12)),
      handler: String.fromCharCode(bytes[hdlr.payloadStart + 8], bytes[hdlr.payloadStart + 9], bytes[hdlr.payloadStart + 10], bytes[hdlr.payloadStart + 11]),
      mediaTimescale, firstDelta
    };
  }
  function lpBuildMetaBox(key, value) {
    const kb = lpAscii(key); const kEntry = lpCat(lpU32(8 + 4 + kb.length), lpAscii('mdta'), kb);
    const dataBox = lpBox('data', lpU32(1), lpU32(0), lpAscii(value));
    const ilst = lpBox('ilst', lpCat(lpU32(dataBox.length + 8), lpU32(1), dataBox));
    const keys = lpFullBox('keys', 0, 0, lpU32(1), kEntry);
    const hdlr = lpFullBox('hdlr', 0, 0, lpU32(0), lpAscii('mdta'), lpU32(0), lpU32(0), lpU32(0), lpU8(0));
    return lpBox('meta', hdlr, keys, ilst);
  }
  function lpRebuildMeta(bytes, meta, dropKeys) {
    const looksBox = off => {
      if (off + 8 > meta.end) return false;
      const view = lpView(bytes); const size = view.getUint32(off);
      if (size < 8 || off + size > meta.end) return false;
      for (let i = 4; i < 8; i++) { const c = bytes[off + i]; if (c < 0x20 || c > 0x7e) return false; }
      return true;
    };
    let ps = meta.payloadStart; if (!looksBox(ps) && looksBox(ps + 4)) ps += 4;
    const kids = lpReadBoxes(bytes, ps, meta.end);
    const hdlr = kids.find(k => k.type === 'hdlr'); const keysBox = kids.find(k => k.type === 'keys'); const ilstBox = kids.find(k => k.type === 'ilst');
    if (!keysBox || !ilstBox) return null;
    const view = lpView(bytes); const names = []; const rawKeys = [];
    let off = keysBox.payloadStart + 8;
    while (off + 8 <= keysBox.end) {
      const size = view.getUint32(off); if (size < 8 || off + size > keysBox.end) break;
      rawKeys.push(bytes.subarray(off, off + size)); names.push(lpDec.decode(bytes.subarray(off + 8, off + size))); off += size;
    }
    const remap = new Map(); const keptKeys = [];
    names.forEach((name, i) => { if (!dropKeys.has(name)) { remap.set(i + 1, keptKeys.length + 1); keptKeys.push(rawKeys[i]); } });
    const keptItems = [];
    lpReadBoxes(bytes, ilstBox.payloadStart, ilstBox.end).forEach(item => {
      const nIdx = remap.get(view.getUint32(item.start + 4)); if (!nIdx) return;
      const raw = bytes.slice(item.start, item.end); new DataView(raw.buffer).setUint32(4, nIdx); keptItems.push(raw);
    });
    const keysNew = lpFullBox('keys', 0, 0, lpU32(keptKeys.length), ...keptKeys);
    const ilstNew = lpBox('ilst', ...keptItems);
    const hdlrBox = hdlr ? bytes.slice(hdlr.start, hdlr.end) : lpFullBox('hdlr', 0, 0, lpU32(0), lpAscii('mdta'), lpU32(0), lpU32(0), lpU32(0), lpU8(0));
    return lpBox('meta', hdlrBox, keysNew, ilstNew);
  }
  function lpBuildStillTrack(o) {
    const matrix = lpCat(lpU32(0x00010000), lpU32(0), lpU32(0), lpU32(0), lpU32(0x00010000), lpU32(0), lpU32(0), lpU32(0), lpU32(0x40000000));
    const sampleDuration = Math.max(1, Math.round(o.sampleDuration || 1));
    const stillTicks = Math.max(0, Math.min(o.stillTicks || 0, Math.max(0, o.duration - 1)));
    const trackDuration = (stillTicks > 0 ? stillTicks : 0) + sampleDuration;
    const tkhd = lpFullBox('tkhd', 0, 0x000003, lpU32(o.creationTime), lpU32(o.creationTime), lpU32(o.trackId), lpU32(0), lpU32(trackDuration), lpU32(0), lpU32(0), lpU16(0), lpU16(0), lpU16(0x0100), lpU16(0), matrix, lpU32(0), lpU32(0));
    const edits = stillTicks > 0
      ? [lpU32(stillTicks), lpI32(-1), lpU32(0x00010000), lpU32(sampleDuration), lpU32(0), lpU32(0x00010000)]
      : [lpU32(sampleDuration), lpU32(0), lpU32(0x00010000)];
    const edts = lpBox('edts', lpFullBox('elst', 0, 0, lpU32(edits.length / 3), ...edits));
    const mdhd = lpFullBox('mdhd', 0, 0, lpU32(o.creationTime), lpU32(o.creationTime), lpU32(o.timescale), lpU32(sampleDuration), lpU16(0x55c4), lpU16(0));
    const handlerName = 'Core Media Metadata';
    const hdlr = lpFullBox('hdlr', 0, 0, lpAscii('mhlr'), lpAscii('meta'), lpAscii('appl'), lpU32(0), lpU32(0), lpU8(handlerName.length), lpAscii(handlerName));
    const dataHandlerName = 'Core Media Data Handler';
    const dataHdlr = lpFullBox('hdlr', 0, 0, lpAscii('dhlr'), lpAscii('alis'), lpU32(0), lpU32(0), lpU32(0), lpU8(dataHandlerName.length), lpAscii(dataHandlerName));
    const dinf = lpBox('dinf', lpFullBox('dref', 0, 0, lpU32(1), lpFullBox('url ', 0, 1)));
    const keyd = lpBox('keyd', lpAscii('mdta'), lpAscii(LP_STILL_KEY));
    const dtyp = lpBox('dtyp', lpU32(0), lpU32(LP_STILL_DATATYPE));
    const keyAtom = lpCat(lpU32(8 + keyd.length + dtyp.length), lpU32(1), keyd, dtyp);
    const mebx = lpBox('mebx', new Uint8Array(6), lpU16(1), lpBox('keys', keyAtom));
    const stsd = lpFullBox('stsd', 0, 0, lpU32(1), mebx);
    const stts = lpFullBox('stts', 0, 0, lpU32(1), lpU32(1), lpU32(sampleDuration));
    const stsc = lpFullBox('stsc', 0, 0, lpU32(1), lpU32(1), lpU32(1), lpU32(1));
    const sample = lpCat(lpU32(9), lpU32(1), lpU8(0xff));
    const stsz = lpFullBox('stsz', 0, 0, lpU32(0), lpU32(1), lpU32(sample.length));
    const stco = lpFullBox('stco', 0, 0, lpU32(1), lpU32(o.chunkOffset));
    const stbl = lpBox('stbl', stsd, stts, stsc, stsz, stco);
    const minf = lpBox('minf', lpFullBox('nmhd', 0, 0), dataHdlr, dinf, stbl);
    const mdia = lpBox('mdia', mdhd, hdlr, minf);
    return lpBox('trak', tkhd, edts, mdia);
  }
  function lpInjectLivePhoto(movBytes, opts) {
    opts = opts || {};
    const uuid = opts.uuid || '';
    const top = lpReadBoxes(movBytes);
    const moov = top.find(b => b.type === 'moov');
    if (!moov) throw new Error('MOV 里没有 moov');
    if (moov.end !== movBytes.length) throw new Error('MOV 结构不符合预期，无法写入配对信息');
    const mvhd = lpReadMvhd(movBytes, moov);
    if (!mvhd || !mvhd.timescale) throw new Error('无法读取 MOV 时间基');
    const kids = lpChildren(movBytes, moov);
    const infos = kids.filter(b => b.type === 'trak').map(t => lpReadTrak(movBytes, t)).filter(Boolean);
    const videoTrak = infos.find(t => t.handler === 'vide');
    if (!videoTrak) throw new Error('MOV 里没有视频轨');
    let maxTrackId = 0; infos.forEach(t => { if (t.trackId > maxTrackId) maxTrackId = t.trackId; });
    const newTrackId = Math.max(maxTrackId + 1, mvhd.nextTrackId || 0);
    let metaBoxBytes = null;
    const udta = kids.find(b => b.type === 'udta');
    if (udta) { const m = lpChildren(movBytes, udta).find(x => x.type === 'meta'); if (m) metaBoxBytes = movBytes.slice(m.start, m.end); }
    if (!metaBoxBytes) { const m = kids.find(b => b.type === 'meta'); if (m) metaBoxBytes = movBytes.slice(m.start, m.end); }
    if (metaBoxBytes) {
      try {
        const mb = lpReadBoxes(metaBoxBytes)[0];
        if (mb && lpDec.decode(metaBoxBytes).includes('com.apple.quicktime.content.identifier')) {
          const rebuilt = lpRebuildMeta(metaBoxBytes, mb, new Set(['major_brand', 'minor_version', 'compatible_brands']));
          if (rebuilt) metaBoxBytes = rebuilt;
        } else if (uuid) metaBoxBytes = lpBuildMetaBox('com.apple.quicktime.content.identifier', uuid);
      } catch (e) { if (uuid) metaBoxBytes = lpBuildMetaBox('com.apple.quicktime.content.identifier', uuid); }
    } else if (uuid) metaBoxBytes = lpBuildMetaBox('com.apple.quicktime.content.identifier', uuid);
    const stillTicks = Math.round(Math.max(0, Number(opts.stillTimeSec) || 0) * mvhd.timescale);
    const sampleDuration = (videoTrak.mediaTimescale > 0 && videoTrak.firstDelta > 0)
      ? Math.max(1, Math.round(videoTrak.firstDelta * mvhd.timescale / videoTrak.mediaTimescale))
      : Math.max(1, Math.round(mvhd.duration / 30));
    const prefix = movBytes.subarray(0, moov.start);
    const sampleMdat = lpBox('mdat', lpCat(lpU32(9), lpU32(1), lpU8(0xff)));
    const assemble = chunkOffset => {
      const newTrak = lpBuildStillTrack({ trackId: newTrackId, videoTrackId: videoTrak.trackId, timescale: mvhd.timescale, duration: mvhd.duration, stillTicks, sampleDuration, creationTime: mvhd.creation || 0, chunkOffset });
      const outKids = []; let trakInserted = false;
      kids.forEach(k => {
        if (k.type === 'meta') return;
        if (k.type === 'udta') {
          const rest = lpChildren(movBytes, k).filter(c => c.type !== 'meta');
          if (!trakInserted) { outKids.push(newTrak); trakInserted = true; }
          if (rest.length) outKids.push(lpBox('udta', ...rest.map(c => movBytes.subarray(c.start, c.end))));
          return;
        }
        if (k.type === 'trak') { outKids.push(movBytes.subarray(k.start, k.end)); return; }
        if (k.type === 'mvhd') {
          const mv = movBytes.slice(k.start, k.end); lpView(mv).setUint32(mv.length - 4, newTrackId + 1); outKids.push(mv); return;
        }
        outKids.push(movBytes.subarray(k.start, k.end));
      });
      if (!trakInserted) outKids.push(newTrak);
      if (metaBoxBytes) outKids.push(metaBoxBytes);
      return lpBox('moov', ...outKids);
    };
    const draft = assemble(0);
    const moovBytes = assemble(prefix.length + 8);
    if (moovBytes.length !== draft.length) throw new Error('MOV 配对轨道写入失败');
    return lpCat(prefix, sampleMdat, moovBytes);
  }
  function lpSerializeIfd(entries, ifdStart) {
    const list = entries.slice().sort((a, b) => a.tag - b.tag); const n = list.length;
    const headerLen = 2 + n * 12 + 4; const table = []; const extra = []; let cursor = ifdStart + headerLen;
    const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };
    list.forEach(e => {
      const count = e.data.length / sizes[e.type]; let vf;
      if (e.data.length <= 4) { const pad = new Uint8Array(4); pad.set(e.data); vf = pad; }
      else { vf = lpU32(cursor); const padded = e.data.length % 2 ? lpCat(e.data, new Uint8Array(1)) : e.data; extra.push(padded); cursor += padded.length; }
      table.push(lpCat(lpU16(e.tag), lpU16(e.type), lpU32(count), vf));
    });
    return lpCat(lpU16(n), ...table, lpU32(0), ...extra);
  }
  function lpBuildExifApp1(uuid) {
    const idBytes = lpAscii(uuid + '\0');
    const header = lpCat(lpAscii('Apple iOS'), new Uint8Array([0x00, 0x00, 0x01]), lpAscii('MM'));
    const makerNote = lpCat(header, lpU16(1), lpCat(lpU16(0x0011), lpU16(2), lpU32(idBytes.length), lpU32(header.length + 2 + 12 + 4)), lpU32(0), idBytes);
    const makeIfd0 = exifStart => [
      { tag: 0x0112, type: 3, data: lpU16(1) },
      { tag: 0x0131, type: 2, data: lpAscii('ONERLAND\0') },
      { tag: 0x8769, type: 4, data: lpU32(exifStart) }
    ];
    const exifEntries = () => [
      { tag: 0x9000, type: 7, data: lpAscii('0232') },
      { tag: 0xa001, type: 3, data: lpU16(1) },
      { tag: 0x927c, type: 7, data: makerNote }
    ];
    const ifd0Start = 8;
    const size0 = lpSerializeIfd(makeIfd0(0), ifd0Start).length;
    const exifStart = ifd0Start + size0;
    const ifd0 = lpSerializeIfd(makeIfd0(exifStart), ifd0Start);
    const exifIfd = lpSerializeIfd(exifEntries(), exifStart);
    const tiff = lpCat(lpAscii('MM'), lpU16(0x002a), lpU32(8), ifd0, exifIfd);
    const payload = lpCat(lpAscii('Exif\0\0'), tiff);
    return lpCat(lpU8(0xff, 0xe1), lpU16(payload.length + 2), payload);
  }
  function lpInsertExifIntoJpeg(jpegBytes, app1) {
    if (jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) throw new Error('封面不是 JPEG 数据');
    let off = 2; let insertAt = 2;
    while (off + 4 <= jpegBytes.length) {
      if (jpegBytes[off] !== 0xff) break;
      const marker = jpegBytes[off + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (jpegBytes[off + 2] << 8) | jpegBytes[off + 3];
      const segEnd = off + 2 + segLen;
      if (marker === 0xe0) insertAt = segEnd;
      if (marker === 0xe1) {
        const isExif = jpegBytes[off + 4] === 0x45 && jpegBytes[off + 5] === 0x78 && jpegBytes[off + 6] === 0x69 && jpegBytes[off + 7] === 0x66;
        if (isExif) return lpCat(jpegBytes.subarray(0, off), app1, jpegBytes.subarray(segEnd));
      }
      off = segEnd;
    }
    return lpCat(jpegBytes.subarray(0, insertAt), app1, jpegBytes.subarray(insertAt));
  }
  async function lpBuildPvtZip(coverBlob, movBlob, uuid) {
    const JSZip = await loadJSZip();
    const stem = `LIVE_${String(uuid || '').slice(0, 8)}`;
    const folder = `${stem}.pvt/`;
    const now = new Date();
    const fileOpts = { date: now, unixPermissions: 0o100644 };
    const dirOpts = { dir: true, date: now, unixPermissions: 0o040755 };
    const plist = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>PFVideoComplementMetadataVersionKey</key>\n\t<string>1</string>\n</dict>\n</plist>\n';
    const zip = new JSZip();
    zip.file(folder, null, dirOpts);
    zip.file(`${folder}${stem}.JPG`, coverBlob, fileOpts);
    zip.file(`${folder}${stem}.MOV`, movBlob, fileOpts);
    zip.file(`${folder}metadata.plist`, plist, fileOpts);
    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/zip', platform: 'UNIX' });
    return { blob, stem };
  }
    function openLive(body) {
    body.innerHTML = `${localNote()}
      <div class="it-tabs mt-live-tabs" id="mt-live-modes">
        <button type="button" class="it-tab is-on" data-live-mode="mp4jpg">安卓 Live</button>
        <button type="button" class="it-tab" data-live-mode="ioslive">iPhone Live</button>
        <button type="button" class="it-tab" data-live-mode="gif">GIF 动图</button>
      </div>
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="mt-live-file" accept="video/*" /><span id="mt-live-file-label">选择视频</span></label>
        <span class="it-muted" id="mt-live-file-name">先选文件</span>
      </div>
      <div class="it-panel mt-warn" id="mt-live-tip"></div>
      <div class="it-panel" id="mt-live-edit-panel">
        <div class="it-control-grid mt-live-shape-row">
          <label class="it-field"><span class="pt-label">裁剪形状</span><select id="mt-live-shape"><option value="orig" selected>原比例</option><option value="free">自由（任意比例）</option><option value="1:1">1:1 方形</option><option value="3:4">3:4 竖版</option><option value="4:3">4:3 横版</option><option value="9:16">9:16 竖屏</option><option value="16:9">16:9 宽屏</option></select></label>
          <div class="it-field"><span class="pt-label">截取片段</span><span class="mt-live-tl-summary" id="mt-live-tl-summary">导入视频后拖动时间轴</span></div>
        </div>
        <div class="it-hidden" id="mt-live-video-editor">
          <div class="mt-live-stage-wrap" id="mt-live-stage-wrap">
            <div class="mt-live-stage" id="mt-live-stage">
              <video id="mt-live-video" playsinline muted preload="metadata"></video>
              <div class="mt-live-crop" id="mt-live-crop">
                <span class="mt-live-crop-size" id="mt-live-crop-size"></span>
                <button type="button" class="mt-live-handle" id="mt-live-handle" aria-label="拖动裁剪框大小"></button>
              </div>
            </div>
          </div>
          <div class="mt-live-transport">
            <button type="button" class="it-mini-btn" id="mt-live-play">▶ 播放</button>
            <span class="mt-live-time" id="mt-live-time">0.0s / 0.0s</span>
            <span class="it-muted mt-live-tip-mini">拖画面框裁尺寸（右下角向内拖缩小），拖时间轴两端裁时长</span>
          </div>
          <div class="mt-live-timeline" id="mt-live-timeline">
            <div class="mt-live-track" id="mt-live-track">
              <div class="mt-live-range" id="mt-live-range"></div>
              <button type="button" class="mt-live-tl-handle mt-live-tl-start" id="mt-live-tl-start" aria-label="截取开始时间"></button>
              <button type="button" class="mt-live-tl-handle mt-live-tl-end" id="mt-live-tl-end" aria-label="截取结束时间"></button>
            </div>
            <div class="mt-live-tl-label"><span id="mt-live-tl-start-label">0.0s</span><span id="mt-live-tl-end-label">0.0s</span></div>
          </div>
          <div class="it-muted">预览只循环播放所选片段；导出的 Live 图会按当前框选尺寸和截取时段处理。</div>
        </div>
      </div>
      <div class="it-panel it-hidden" id="mt-live-gif-panel">
        <div class="it-control-grid">
          <label class="it-field"><span class="pt-label">帧率 FPS</span><select id="mt-live-fps"><option value="6">6 fps</option><option value="8" selected>8 fps</option><option value="10">10 fps</option><option value="12">12 fps</option></select></label>
          <label class="it-field"><span class="pt-label">压缩体积上限</span><select id="mt-live-max"><option value="1048576">≤ 1MB</option><option value="5242880" selected>≤ 5MB</option></select></label>
        </div>
        <label class="it-field"><span class="pt-label">底部字幕（可选，一句话）</span><input type="text" id="mt-live-subtitle" maxlength="40" placeholder="例如：笑死我了" /></label>
        <div class="it-muted">GIF 模式可选视频或连拍图片；视频同样可用上方可视化裁剪，图片可调形状。</div>
      </div>
      <div class="pt-row">
        <button type="button" class="pt-primary" id="mt-live-run">开始生成</button>
        <span class="it-muted" id="mt-live-status">先选一段视频</span>
      </div>
      <progress id="mt-live-progress" max="100" value="0"></progress>
      <div id="mt-live-result" class="it-panel it-hidden"></div>
      <div class="it-muted">全部在浏览器本地处理，不上传；导出的文件不会保留原始拍摄信息。</div>`;

    let mode = 'mp4jpg';
    let files = [];
    const SHAPE_AR = { 'orig': 0, '1:1': 1, '3:4': 3 / 4, '4:3': 4 / 3, '9:16': 9 / 16, '16:9': 16 / 9 };
    let busy = false, cancelled = false;
    let outUrls = [];
    let videoUrl = '';
    let videoMeta = null;
    let cropRect = { x: 0, y: 0, w: 1, h: 1 };
    let trimStart = 0, trimEnd = 3;
    const fileInput = $('#mt-live-file', body);
    const fileNameEl = $('#mt-live-file-name', body);
    const statusEl = $('#mt-live-status', body);
    const progressEl = $('#mt-live-progress', body);
    const resultEl = $('#mt-live-result', body);
    const gifPanel = $('#mt-live-gif-panel', body);
    const tipEl = $('#mt-live-tip', body);
    const runBtn = $('#mt-live-run', body);
    const shapeSel = $('#mt-live-shape', body);
    const videoEditor = $('#mt-live-video-editor', body);
    const stageWrap = $('#mt-live-stage-wrap', body);
    const stageEl = $('#mt-live-stage', body);
    const videoEl = $('#mt-live-video', body);
    const cropEl = $('#mt-live-crop', body);
    const cropSizeEl = $('#mt-live-crop-size', body);
    const cropHandle = $('#mt-live-handle', body);
    const playBtn = $('#mt-live-play', body);
    const timeEl = $('#mt-live-time', body);
    const timelineEl = $('#mt-live-timeline', body);
    const trackEl = $('#mt-live-track', body);
    const rangeEl = $('#mt-live-range', body);
    const tlStartHandle = $('#mt-live-tl-start', body);
    const tlEndHandle = $('#mt-live-tl-end', body);
    const tlStartLabel = $('#mt-live-tl-start-label', body);
    const tlEndLabel = $('#mt-live-tl-end-label', body);
    const tlSummary = $('#mt-live-tl-summary', body);

    function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function setProgress(pct, text) {
      progressEl.value = Math.max(0, Math.min(100, Math.round(pct)));
      if (text != null) statusEl.textContent = text;
    }
    function cleanupResult() {
      outUrls.forEach(u => URL.revokeObjectURL(u)); outUrls = [];
      resultEl.classList.add('it-hidden'); resultEl.innerHTML = '';
    }
    function clearVideoEditor() {
      try { videoEl.pause(); } catch (e) {}
      videoEl.onloadedmetadata = null; videoEl.ontimeupdate = null; videoEl.onplay = null; videoEl.onpause = null; videoEl.onerror = null;
      try { videoEl.removeAttribute('src'); videoEl.load(); } catch (e) {}
      if (videoUrl) { URL.revokeObjectURL(videoUrl); videoUrl = ''; }
      videoMeta = null;
      cropRect = { x: 0, y: 0, w: 1, h: 1 };
      trimStart = 0; trimEnd = 3;
      videoEditor.classList.add('it-hidden');
      tlSummary.textContent = '导入视频后拖动时间轴';
      playBtn.textContent = '▶ 播放';
      timeEl.textContent = '0.0s / 0.0s';
      stageEl.style.width = ''; stageEl.style.height = '';
    }
    function targetAspect() {
      const key = shapeSel.value || 'orig';
      if (key === 'orig') return videoMeta ? videoMeta.w / videoMeta.h : 0;
      return SHAPE_AR[key] || 0;
    }
    function fitCropForShape() {
      if (!videoMeta) { cropRect = { x: 0, y: 0, w: 1, h: 1 }; return; }
      const key = shapeSel.value || 'orig';
      if (key === 'orig') { cropRect = { x: 0, y: 0, w: 1, h: 1 }; return; }
      if (key === 'free') return;
      const ar = SHAPE_AR[key] || 0;
      const vw = videoMeta.w, vh = videoMeta.h;
      if (!ar) { cropRect = { x: 0, y: 0, w: 1, h: 1 }; return; }
      let w = 1, h = 1;
      if (vw / vh > ar) { h = 1; w = (ar * vh) / vw; }
      else { w = 1; h = vw / (ar * vh); }
      w = clampNum(w, 0.05, 1); h = clampNum(h, 0.05, 1);
      cropRect = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    }
    function currentCropPx() {
      if (!videoMeta) return null;
      const vw = videoMeta.w, vh = videoMeta.h;
      let w = Math.max(2, Math.floor((cropRect.w * vw) / 2) * 2);
      let h = Math.max(2, Math.floor((cropRect.h * vh) / 2) * 2);
      w = Math.min(w, Math.max(2, Math.floor(vw / 2) * 2));
      h = Math.min(h, Math.max(2, Math.floor(vh / 2) * 2));
      let x = Math.max(0, Math.min(vw - w, Math.floor((cropRect.x * vw) / 2) * 2));
      let y = Math.max(0, Math.min(vh - h, Math.floor((cropRect.y * vh) / 2) * 2));
      return { x, y, w, h, vw, vh };
    }
    function layoutStage() {
      if (!videoMeta) return;
      const wrapW = Math.max(160, stageWrap.clientWidth || 320);
      const maxH = Math.min(260, Math.max(160, Math.round(window.innerHeight * 0.32)));
      const ratio = videoMeta.w / Math.max(1, videoMeta.h);
      let w = wrapW, h = w / ratio;
      if (h > maxH) { h = maxH; w = h * ratio; }
      stageEl.style.width = `${Math.round(w)}px`;
      stageEl.style.height = `${Math.round(h)}px`;
      updateCropUI();
    }
    function updateCropUI() {
      if (!videoMeta) return;
      cropEl.style.left = `${cropRect.x * 100}%`;
      cropEl.style.top = `${cropRect.y * 100}%`;
      cropEl.style.width = `${cropRect.w * 100}%`;
      cropEl.style.height = `${cropRect.h * 100}%`;
      const px = currentCropPx();
      if (px) cropSizeEl.textContent = `${px.w}×${px.h}`;
    }
    function updateTimelineUI() {
      const dur = videoMeta ? Math.max(0.1, videoMeta.dur) : 3;
      const a = clampNum(trimStart, 0, dur);
      const b = clampNum(trimEnd, a + 0.01, dur);
      const p1 = (a / dur) * 100, p2 = (b / dur) * 100;
      rangeEl.style.left = `${p1}%`;
      rangeEl.style.width = `${Math.max(0.5, p2 - p1)}%`;
      tlStartHandle.style.left = `${p1}%`;
      tlEndHandle.style.left = `${p2}%`;
      tlStartLabel.textContent = `${a.toFixed(1)}s`;
      tlEndLabel.textContent = `${b.toFixed(1)}s`;
      tlSummary.textContent = `截取 ${a.toFixed(2)}s – ${b.toFixed(2)}s（${Math.max(0, b - a).toFixed(2)}s）`;
      if (videoMeta && (videoEl.currentTime < a - 0.02 || videoEl.currentTime > b + 0.02)) {
        try { videoEl.currentTime = a; } catch (e) {}
      }
      updateTimeUI();
    }
    function updateTimeUI() {
      if (!videoMeta) return;
      const t = clampNum(videoEl.currentTime || trimStart, 0, videoMeta.dur);
      timeEl.textContent = `${t.toFixed(1)}s / ${videoMeta.dur.toFixed(1)}s`;
    }
    function loadVideoEditor(file) {
      clearVideoEditor();
      if (!file || !(file.type || '').startsWith('video/')) return;
      videoUrl = URL.createObjectURL(file);
      videoEl.src = videoUrl;
      videoEl.muted = true; videoEl.playsInline = true;
      videoEditor.classList.remove('it-hidden');
      videoEl.onloadedmetadata = () => {
        const dur = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 3;
        videoMeta = { w: videoEl.videoWidth || 1280, h: videoEl.videoHeight || 720, dur };
        trimStart = 0;
        trimEnd = Math.min(dur, 3);
        if (trimEnd - trimStart < 0.3) trimEnd = Math.min(dur, trimStart + 0.3);
        fitCropForShape();
        layoutStage();
        updateCropUI();
        updateTimelineUI();
        try { videoEl.currentTime = trimStart; } catch (e) {}
        const p = videoEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      };
      videoEl.onerror = () => { toast('视频预览加载失败，请换一个视频'); };
      videoEl.ontimeupdate = () => {
        if (!videoMeta) return;
        const t = videoEl.currentTime;
        if (t >= trimEnd - 0.015) {
          try { videoEl.currentTime = trimStart; } catch (e) {}
          if (!videoEl.paused) { const p = videoEl.play(); if (p && p.catch) p.catch(() => {}); }
        } else if (t < trimStart - 0.05) {
          try { videoEl.currentTime = trimStart; } catch (e) {}
        }
        updateTimeUI();
      };
      videoEl.onplay = () => { playBtn.textContent = '⏸ 暂停'; };
      videoEl.onpause = () => { playBtn.textContent = '▶ 播放'; };
      try { videoEl.load(); } catch (e) {}
    }
    // 裁剪框拖动：移动 / 右下角缩放（保持所选形状比例）
    let cropDrag = null;
    cropEl.addEventListener('pointerdown', ev => {
      if (!videoMeta) return;
      ev.preventDefault();
      const sr = stageEl.getBoundingClientRect();
      const resize = ev.target === cropHandle || (cropHandle.contains && cropHandle.contains(ev.target));
      cropDrag = { mode: resize ? 'resize' : 'move', x0: ev.clientX, y0: ev.clientY, rect: sr, start: { ...cropRect } };
      try {
        if (resize && cropHandle.setPointerCapture) cropHandle.setPointerCapture(ev.pointerId);
        else cropEl.setPointerCapture(ev.pointerId);
      } catch (e) {}
      ev.preventDefault();
      ev.stopPropagation();
    });
    const onCropMove = ev => {
      if (!cropDrag) return;
      if (ev.cancelable) ev.preventDefault();
      const dx = (ev.clientX - cropDrag.x0) / Math.max(1, cropDrag.rect.width);
      const dy = (ev.clientY - cropDrag.y0) / Math.max(1, cropDrag.rect.height);
      const st = cropDrag.start;
      if (cropDrag.mode === 'move') {
        cropRect = {
          x: clampNum(st.x + dx, 0, 1 - st.w),
          y: clampNum(st.y + dy, 0, 1 - st.h),
          w: st.w, h: st.h
        };
      } else {
        let nw = clampNum(st.w + dx, 0.05, 1 - st.x);
        let nh = clampNum(st.h + dy, 0.05, 1 - st.y);
        if (shapeSel.value === 'free') {
          cropRect = { x: st.x, y: st.y, w: nw, h: nh };
        } else {
          const ar = targetAspect();
          const ratio = (ar && videoMeta) ? (videoMeta.w / (ar * videoMeta.h)) : 1; // 归一化 h / w
          const changeW = Math.abs(nw - st.w), changeH = Math.abs(nh - st.h);
          if (changeH > changeW) nw = nh / ratio; else nh = nw * ratio;
          nw = clampNum(nw, 0.05, 1 - st.x);
          nh = clampNum(nh, 0.05, 1 - st.y);
          if (nw * ratio > 1 - st.y) { nw = (1 - st.y) / ratio; }
          if (nh / ratio > 1 - st.x) { nh = (1 - st.x) * ratio; }
          nw = clampNum(nw, 0.05, 1 - st.x);
          nh = clampNum(nh, 0.05, 1 - st.y);
          cropRect = { x: st.x, y: st.y, w: nw, h: nh };
        }
      }
      updateCropUI();
    };
    window.addEventListener('pointermove', onCropMove, { passive: false });
    // 时间轴拖动：起止滑块 / 整体平移 / 点击定位
    let tlDrag = null;
    function durNow() { return videoMeta ? Math.max(0.1, videoMeta.dur) : 3; }
    function startTlDrag(ev, type) {
      if (!videoMeta) return;
      ev.preventDefault(); ev.stopPropagation();
      tlDrag = { type, x0: ev.clientX, rect: trackEl.getBoundingClientRect(), start0: trimStart, end0: trimEnd };
    }
    tlStartHandle.addEventListener('pointerdown', ev => startTlDrag(ev, 'start'));
    tlEndHandle.addEventListener('pointerdown', ev => startTlDrag(ev, 'end'));
    rangeEl.addEventListener('pointerdown', ev => startTlDrag(ev, 'move'));
    trackEl.addEventListener('pointerdown', ev => {
      if (!videoMeta || ev.target === tlStartHandle || ev.target === tlEndHandle || ev.target === rangeEl) return;
      const r = trackEl.getBoundingClientRect();
      const t = clampNum((ev.clientX - r.left) / Math.max(1, r.width) * durNow(), 0, durNow());
      try { videoEl.currentTime = t; } catch (e) {}
      updateTimeUI();
    });
    const onTlMove = ev => {
      if (!tlDrag || !videoMeta) return;
      const dur = durNow();
      const dx = ((ev.clientX - tlDrag.x0) / Math.max(1, tlDrag.rect.width)) * dur;
      if (tlDrag.type === 'start') {
        trimStart = clampNum(tlDrag.start0 + dx, 0, trimEnd - 0.3);
      } else if (tlDrag.type === 'end') {
        trimEnd = clampNum(tlDrag.end0 + dx, trimStart + 0.3, dur);
      } else {
        const len = Math.min(dur, Math.max(0.3, tlDrag.end0 - tlDrag.start0));
        const ns = clampNum(tlDrag.start0 + dx, 0, dur - len);
        trimStart = ns; trimEnd = ns + len;
      }
      updateTimelineUI();
    };
    window.addEventListener('pointermove', onTlMove);
    const onPointerUp = () => { cropDrag = null; tlDrag = null; };
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    shapeSel.addEventListener('change', () => {
      if (videoMeta) { fitCropForShape(); updateCropUI(); }
    });
    playBtn.addEventListener('click', () => {
      if (!videoMeta) return;
      if (videoEl.paused) {
        if (videoEl.currentTime < trimStart || videoEl.currentTime >= trimEnd - 0.02) videoEl.currentTime = trimStart;
        const p = videoEl.play(); if (p && p.catch) p.catch(() => {});
      } else videoEl.pause();
    });
    const onResize = () => { if (videoMeta) layoutStage(); };
    window.addEventListener('resize', onResize);

    function liveEditOpts() {
      const shapeKey = shapeSel.value || 'orig';
      const crop = videoMeta ? currentCropPx() : null;
      const dur = videoMeta ? Math.max(0.3, trimEnd - trimStart) : 3;
      const aspect = shapeKey === 'free'
        ? (crop && crop.h ? crop.w / crop.h : 0)
        : (shapeKey === 'orig' ? (videoMeta ? videoMeta.w / videoMeta.h : 0) : (SHAPE_AR[shapeKey] || 0));
      return {
        aspect,
        shapeKey,
        start: videoMeta ? trimStart : 0,
        duration: dur,
        crop
      };
    }
    function updateModeUI() {
      gifPanel.classList.toggle('it-hidden', mode !== 'gif');
      $('#mt-live-file-label', body).textContent = mode === 'gif' ? '选择视频 / 连拍图片' : '选择视频';
      fileInput.accept = mode === 'gif' ? 'video/*,image/*' : 'video/*';
      fileInput.multiple = mode === 'gif';
      if (mode === 'mp4jpg') tipEl.innerHTML = '<span class="mt-live-tip-inline">安卓 Live：手机相册里可能不动，发到微博 / 小红书能动。</span><span class="mt-live-tip-sub">导入视频后可拖动画面框裁尺寸、拖动时间轴裁时长，导出单文件动态照片。</span>';
      else if (mode === 'ioslive') tipEl.innerHTML = '<span class="mt-live-tip-inline">导出 Apple 实况包（.pvt.zip）：JPG 与 MOV 共用同一串 UUID，并带 metadata.plist。</span><span class="mt-live-tip-sub">在「文件」App 解压后打开实况包，点顶部中间的实况包名称 →「存储到照片」；入口不在左下角「分享」里。</span>';
      else tipEl.innerHTML = '支持视频或连拍图片（可多选）；视频可拖动画面框与时间轴裁剪，图片可调形状；可加底部一句话字幕，并自动压缩到所选体积上限（1MB / 5MB）。';
      cleanupResult();
      clearVideoEditor();
      setProgress(0, files.length ? `已选择 ${files.length} 个文件` : '先选一段视频');
    }
    $('#mt-live-modes', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-live-mode]');
      if (!btn) return;
      mode = btn.dataset.liveMode;
      $all('[data-live-mode]', body).forEach(b => b.classList.toggle('is-on', b === btn));
      files = []; fileInput.value = ''; fileNameEl.textContent = '先选文件';
      updateModeUI();
    });
    fileInput.addEventListener('change', ev => {
      files = Array.from(ev.target.files || []);
      if (mode !== 'gif') files = files.slice(0, 1);
      fileNameEl.textContent = files.length ? (files.length === 1 ? `${files[0].name} · ${fmtBytes(files[0].size)}` : `已选择 ${files.length} 张连拍图片`) : '先选文件';
      ev.target.value = '';
      cleanupResult();
      if (files.length && (files[0].type || '').startsWith('video/')) {
        loadVideoEditor(files[0]);
        setProgress(0, '视频已载入，拖动裁剪框和时间轴后点「开始生成」');
      } else {
        clearVideoEditor();
        setProgress(0, files.length ? '文件已选择，点击「开始生成」' : '先选一段视频');
      }
      if (mode === 'mp4jpg' && files.length && files[0].size > 10 * 1024 * 1024) {
        toast('安卓 Live 建议选 3–5 秒短视频（超过 10MB 会处理较慢）');
      }
    });

    async function generateLive() {
      if (!files.length) return toast(mode === 'gif' ? '请选择视频或连拍图片' : '请先选择一个视频文件');
      if (busy) return;
      const isVideo = (files[0].type || '').startsWith('video/');
      if ((mode === 'mp4jpg' || mode === 'ioslive') && !isVideo) return toast('该模式需要选择视频文件');
      busy = true; cancelled = false; runBtn.disabled = true; cleanupResult();
      try {
        if (mode === 'gif') {
          runBtn.textContent = '正在准备工具…';
          setProgress(0, '正在准备 GIF 工具（首次会稍等几秒）…');
          await tick();
          await ensureGif();
          runBtn.textContent = '正在生成…';
          setProgress(0, '正在截取画面…');
          const fps = Number($('#mt-live-fps', body).value) || 8;
          const editOpts = liveEditOpts();
          const frames = await captureGifFrames(files, {
            start: editOpts.start,
            duration: editOpts.duration,
            aspect: editOpts.aspect,
            crop: editOpts.crop,
            fps,
            subtitle: $('#mt-live-subtitle', body).value || ''
          }, p => setProgress(p * 45, `正在截取帧… ${Math.round(p * 100)}%`));
          setProgress(45, '正在生成 GIF…');
          await tick();
          const maxBytes = Number($('#mt-live-max', body).value) || 5242880;
          const blob = await encodeGifFrames(frames, fps, maxBytes, p => setProgress(45 + p * 50, `GIF 编码中… ${Math.round(p * 100)}%`));
          if (cancelled) return;
          const url = URL.createObjectURL(blob); outUrls.push(url);
          const ok = blob.size <= maxBytes;
          setProgress(100, `GIF 已生成 · ${fmtBytes(blob.size)}${ok ? '' : '（已达最小压缩仍略超上限）'}`);
          preview(url, {
            title: 'GIF 表情包', hint: '长按保存 GIF / 也可点击下方下载',
            fileName: `sticker-${Date.now()}.gif`, alt: 'GIF 表情包'
          });
          return;
        }
        // Android Motion Photo / iPhone Live Photo 素材：点生成时自动加载 ffmpeg.wasm 并继续
        runBtn.textContent = '正在准备工具…';
        setProgress(0, ffmpegState.loaded ? '工具准备好了，继续处理…' : '首次使用正在准备工具（约 31 MB，之后自动缓存）…');
        await tick();
        const ff = await getFFmpeg(info => {
          if (cancelled) return;
          const status = info && info.status;
          if (status === 'retry') {
            setProgress(info.percent, `下载中断，正在重试（${info.file}，第 ${info.attempt} 次）… ${info.percent}%`);
            return;
          }
          const label = status === 'cache' || info.allCached ? '正在读取本地缓存工具' : '首次使用正在下载工具（约 31 MB，之后自动缓存）';
          setProgress(info.percent, `${label}… ${info.percent}%（${fmtBytes(info.loaded)} / ${fmtBytes(info.total)}）`);
        });
        runBtn.textContent = '正在生成…';
        if (cancelled) return;
        ffmpegState.onProgress = e => {
          if (cancelled) return;
          const pct = Math.max(0, Math.min(100, Math.round((e && Number(e.progress) || 0) * 100)));
          setProgress(8 + pct * 0.9, `处理中… ${pct}%`);
        };
        ffmpegState.onLog = e => { if (e && typeof e.message === 'string') ffmpegState._lastLog = e.message; };
        const extMatch = files[0].name.match(/\.([a-zA-Z0-9]+)$/);
        const inExt = (extMatch && extMatch[1].toLowerCase()) || 'mp4';
        const inName = `input.${inExt}`;
        await ff.writeFile(inName, new Uint8Array(await files[0].arrayBuffer()));
        if (cancelled) return;
        const editOpts = liveEditOpts();
        setProgress(8, '正在截取封面帧…');
        let coverBlob;
        try { coverBlob = await captureVideoCoverBlob(files[0], { start: editOpts.start + (mode === 'ioslive' ? editOpts.duration / 2 : 0), aspect: editOpts.aspect, crop: editOpts.crop }); }
        catch (coverErr) { throw new Error('封面帧生成失败：' + (coverErr && coverErr.message ? coverErr.message : '无法截取视频首帧')); }
        if (cancelled) return;
        const coverBytes = new Uint8Array(await coverBlob.arrayBuffer());
        const trimInputArgs = ['-ss', String(editOpts.start)];
        const trimOutputArgs = ['-t', String(editOpts.duration)];
        const cropArgs = [];
        if (editOpts.crop) {
          const c = editOpts.crop;
          cropArgs.push('-vf', `crop=${c.w}:${c.h}:${c.x}:${c.y}`);
        } else if (editOpts.aspect > 0) {
          const ar = editOpts.aspect.toFixed(6);
          cropArgs.push('-vf', `crop=w='trunc(min(iw,ih*${ar})/2)*2':h='trunc(min(ih,iw/${ar})/2)*2'`);
        }
        let code;
        if (mode === 'mp4jpg') {
          setProgress(15, '正在生成安卓 Live…');
          code = await ff.exec(['-y', ...trimInputArgs, '-i', inName, ...trimOutputArgs, ...cropArgs, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', 'motion.mp4']);
          if (cancelled) return;
          if (code !== 0) throw new Error('视频转码失败（退出码 ' + code + '）');
          const mp4Bytes = await ff.readFile('motion.mp4');
          const combined = buildMotionPhotoJpeg(coverBytes, mp4Bytes);
          const blob = new Blob([combined], { type: 'image/jpeg' });
          const url = URL.createObjectURL(blob); outUrls.push(url);
          await ff.deleteFile(inName).catch(() => {});
          await ff.deleteFile('motion.mp4').catch(() => {});
          setProgress(100, `安卓 Live 已生成 · ${fmtBytes(blob.size)}`);
          preview(url, {
            title: '安卓 Live',
            hint: '长按保存或点下方下载 .jpg，不同品牌相册支持略有差异',
            fileName: `motion-photo-${Date.now()}.jpg`,
            alt: '安卓 Live 封面'
          });
        } else {
          setProgress(15, '正在生成 iPhone Live 素材…');
          const uuid = (window.crypto && typeof window.crypto.randomUUID === 'function')
            ? window.crypto.randomUUID()
            : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
                const r = Math.random() * 16 | 0;
                return (c === 'x' ? r : (r & 3 | 8)).toString(16);
              });
          code = await ff.exec(['-y', ...trimInputArgs, '-i', inName, ...trimOutputArgs, ...cropArgs, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+use_metadata_tags', '-metadata', `com.apple.quicktime.content.identifier=${uuid}`, '-f', 'mov', 'live.mov']);
          if (cancelled) return;
          if (code !== 0) throw new Error('MOV 转码失败（退出码 ' + code + '）');
          const rawMovBytes = await ff.readFile('live.mov');
          await ff.deleteFile(inName).catch(() => {});
          await ff.deleteFile('live.mov').catch(() => {});
          const movBytes = lpInjectLivePhoto(rawMovBytes, { uuid, stillTimeSec: editOpts.duration / 2 });
          const coverJpegBytes = lpInsertExifIntoJpeg(coverBytes, lpBuildExifApp1(uuid));
          const base = `LIVE_${uuid.slice(0, 8)}`;
          const coverBlob = new File([coverJpegBytes], `${base}.jpg`, { type: 'image/jpeg' });
          const movBlob = new File([movBytes], `${base}.MOV`, { type: 'video/quicktime' });
          const coverUrl = URL.createObjectURL(coverBlob); const movUrl = URL.createObjectURL(movBlob);
          outUrls.push(coverUrl, movUrl);
          setProgress(100, `iPhone Live 包已生成 · 配对编号：${uuid.slice(0, 8)}…`);
          resultEl.classList.remove('it-hidden');
          resultEl.innerHTML = `<div class="pt-label">配对编号：${esc(uuid)}</div>
            <div class="mt-live-pair">
              <img src="${coverUrl}" alt="实况封面" />
              <video controls playsinline src="${movUrl}"></video>
            </div>
            <div class="mt-warn it-muted">已打包为 Apple 实况包：JPG 与 MOV 共用同一串 UUID，并带 metadata.plist。请整包导入，不要把两个文件分开存进相册。</div>
            <div class="mt-live-ios-auto">
              <div class="pt-label">iPhone 存入相册（实况包）</div>
              <div class="it-muted">下载 → 文件 App 解压 → 点开实况包 → 点顶部中间名称「存储到照片」（不在左下角分享里）。</div>
              <button type="button" class="pt-primary" id="mt-live-ios-save">下载实况包（.pvt.zip）</button>
              <ol class="mt-live-ios-steps">
                <li>点「下载实况包」，Safari 提示时点「下载」。</li>
                <li>打开「文件」App →「下载项」，点一下 <code>.pvt.zip</code> 解压。</li>
                <li>点开解压出来的 <code>.pvt</code> 实况包，看到封面预览后继续下一步。</li>
                <li><strong>点屏幕最上方中间的实况包名称</strong>（名称旁有下拉箭头），选「存储到照片」。</li>
              </ol>
              <div class="mt-live-ios-key">入口在顶部中间的名称里，不在左下角「分享」；分享面板里没有「存储到照片」。</div>
              <details class="mt-live-ios-guide">
                <summary>保存时别踩坑</summary>
                <p>不要点左下角「分享」找「存储到照片」；不要选「存储图像」，也不要分开保存 JPG + MOV，否则只会得到静态图或拆成一张照片和一段视频。</p>
              </details>
            </div>
            <div class="pt-row">
              <button type="button" class="pt-secondary" id="mt-live-dl-cover">封面 JPG（备用）</button>
              <button type="button" class="pt-secondary" id="mt-live-dl-mov">MOV（备用）</button>
              <button type="button" class="pt-secondary" id="mt-live-preview-cover">预览封面</button>
            </div>`;
          $('#mt-live-dl-cover', body).addEventListener('click', () => downloadBlob(coverBlob, `${base}.jpg`));
          $('#mt-live-dl-mov', body).addEventListener('click', () => downloadBlob(movBlob, `${base}.MOV`));
          $('#mt-live-ios-save', body).addEventListener('click', async () => {
            const btn = $('#mt-live-ios-save', body); const old = btn.textContent;
            btn.disabled = true; btn.textContent = '正在打包实况包…';
            try {
              const pkg = await lpBuildPvtZip(coverBlob, movBlob, uuid);
              downloadBlob(pkg.blob, `${pkg.stem}.pvt.zip`);
              toast('已下载实况包，请在「文件」App 里按步骤存入照片');
            } catch (err) {
              toast(err && err.message ? err.message : '实况包打包失败，请重试');
            } finally {
              btn.disabled = false; btn.textContent = old;
            }
          });
          $('#mt-live-preview-cover', body).addEventListener('click', () => preview(coverUrl, {
            title: 'iPhone 实况封面', hint: '长按保存封面 / 请使用上方「下载实况包」导入相册',
            fileName: `${base}.jpg`, alt: '实况封面'
          }));
        }
      } catch (err) {
        if (cancelled || (err && err.message === 'cancelled')) return;
        setProgress(0, /加载|加载失败|fetch|Worker/i.test(err && err.message || '')
          ? `工具加载失败，请检查网络后重试：${err && err.message ? err.message : '请重试'}`
          : `生成失败：${err && err.message ? err.message : '请重试'}`);
        toast(/加载|fetch|Worker/i.test(err && err.message || '') ? '工具没准备好，请检查网络后重试' : '生成失败，可点击「开始生成」重试');
        if (err && /ffmpeg|组件|Worker|加载/.test(err.message || '')) resetFFmpeg();
      } finally {
        busy = false; runBtn.disabled = false; runBtn.textContent = '开始生成';
      }
    }
    $('#mt-live-run', body).addEventListener('click', generateLive);
    updateModeUI();
    return () => {
      if (busy) { cancelled = true; resetFFmpeg(); }
      outUrls.forEach(u => URL.revokeObjectURL(u));
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onCropMove);
      window.removeEventListener('pointermove', onTlMove);
      window.removeEventListener('pointerup', onPointerUp);
      clearVideoEditor();
    };
  }

  // ================= 调度 =================
  const TOOLS = {
    compress: { title: '图片压缩 & 转格式', open: openCompress },
    censor: { title: '万能打码', open: openCensor },
    a4: { title: 'A4 排版（PDF）', open: openA4 },
    av: { title: '视频提音频 / 截图', open: openAv },
    live: { title: 'Live 图 / GIF 动图', open: openLive }
  };
  function openMediaTool(key) {
    const def = TOOLS[key];
    if (!def) return toast('工具还没准备好，请稍后重试');
    ensureModal();
    if (currentCleanup) { try { currentCleanup(); } catch (e) { /* ignore */ } currentCleanup = null; }
    titleEl = titleEl || $('#mt-modal-title', modalEl);
    bodyEl = bodyEl || $('#mt-modal-body', modalEl);
    titleEl.textContent = def.title;
    bodyEl.innerHTML = '';
    bodyEl.scrollTop = 0;
    modalEl.classList.remove('hidden');
    lockModalScroll();
    try { currentCleanup = def.open(bodyEl) || null; }
    catch (err) { toast(`工具初始化失败：${err && err.message ? err.message : '请重试'}`); }
  }
  window.openMediaTool = openMediaTool;
  window.MediaTools = { open: openMediaTool, close: closeModal };
})();