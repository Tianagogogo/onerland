/* ONERLAND 按需资源加载器：国内镜像优先，失败逐级回退，不预加载、不阻塞首屏 */
(function () {
  if (window.ONER_LIB) return;

  const LOCAL_VENDOR = {
    'jszip': './assets/vendor/jszip.min.js',
    'heic2any-lite': './assets/vendor/heic2any.min.js',
    'mp4-muxer': './assets/vendor/mp4-muxer.js',
    'exifr': './assets/vendor/exifr-lite.umd.js',
    '@vladmandic/face-api': './assets/vendor/face-api.js'
  };
  function buildUrls(name, ver, file) {
    const pkg = String(name || '').replace(/^\/+/, '');
    const f = String(file || '').replace(/^\/+/, '');
    const local = LOCAL_VENDOR[pkg];
    return (local ? [local] : []).concat([
      `https://registry.npmmirror.com/${pkg}/${ver}/files/${f}`,
      `https://unpkg.zhimg.com/${pkg}@${ver}/${f}`,
      `https://cdn.jsdelivr.net/npm/${pkg}@${ver}/${f}`
    ]);
  }

  function loadScriptFallback(urls, globalName, timeout) {
    const list = Array.isArray(urls) ? urls.filter(Boolean) : [urls];
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    const ms = Number(timeout) > 0 ? Number(timeout) : 18000;
    return new Promise((resolve, reject) => {
      let idx = 0;
      let settled = false;
      function tryNext() {
        if (settled) return;
        if (idx >= list.length) {
          settled = true;
          reject(new Error('组件加载失败，请检查网络后重试'));
          return;
        }
        const src = list[idx++];
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        let done = false;
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          s.remove();
          tryNext();
        }, ms);
        s.onload = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (globalName && !window[globalName]) {
            s.remove();
            tryNext();
            return;
          }
          settled = true;
          resolve(globalName ? window[globalName] : true);
        };
        s.onerror = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          s.remove();
          tryNext();
        };
        document.head.appendChild(s);
      }
      tryNext();
    });
  }

  function loadLib(name, ver, file, globalName) {
    return loadScriptFallback(buildUrls(name, ver, file), globalName);
  }

  async function fetchFirst(urls, as) {
    const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
    let lastErr = null;
    for (let i = 0; i < list.length; i++) {
      try {
        const res = await fetch(list[i], { mode: 'cors', cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = as === 'buffer' ? await res.arrayBuffer() : await res.text();
        return { res, url: list[i], data };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('资源加载失败');
  }

  window.ONER_LIB = { buildUrls, loadScriptFallback, loadLib, fetchFirst };
})();