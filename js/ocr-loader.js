// 🔍 OCR 引擎按需加载
// Tesseract.js 体积大（约 3MB+ wasm + 语言包），只有「票夹截图识别」「海报 OCR 识别」才需要。
// 首屏不再同步引入，等到真正要用时再注入，让首页少下载几 MB。
(() => {
  // 自托管：引擎 / worker / wasm / 中英文语言包全部走同源静态资源，避免国内访问 jsDelivr 失败。
  const TESSERACT_SRC = new URL('assets/ocr/tesseract.min.js', document.baseURI).href;
  const LOAD_TIMEOUT_MS = 25000;
  let pending = null;

  function ensureTesseract() {
    if (typeof window.Tesseract !== 'undefined') return Promise.resolve(window.Tesseract);
    if (pending) return pending;
    pending = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TESSERACT_SRC;
      script.async = true;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        pending = null;
        reject(new Error('OCR 引擎加载超时，请检查网络后重试'));
      }, LOAD_TIMEOUT_MS);
      script.onload = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (typeof window.Tesseract === 'undefined') {
          pending = null;
          reject(new Error('OCR 引擎加载异常，请重试'));
          return;
        }
        resolve(window.Tesseract);
      };
      script.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        pending = null;
        reject(new Error('OCR 引擎加载失败，请检查网络后重试'));
      };
      document.head.appendChild(script);
    });
    return pending;
  }

  // 空闲时预热，不影响首屏（不需要 OCR 的用户永远不会触发这里）
  function warmTesseract() {
    if (typeof window.Tesseract !== 'undefined' || pending) return;
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => { ensureTesseract().catch(() => {}); }, { timeout: 8000 });
    } else {
      setTimeout(() => { ensureTesseract().catch(() => {}); }, 4000);
    }
  }

  window.ensureTesseract = ensureTesseract;
  window.warmTesseract = warmTesseract;

  // 只有管理员（编辑台里有 OCR 入口）才预热
  window.addEventListener('load', () => {
    try {
      const admin = typeof window.canEditContent === 'function' && window.canEditContent();
      if (admin) warmTesseract();
    } catch (e) { /* 忽略 */ }
  });
})();
