/* ================= 🚚 域名搬家：旧站导出 → 新站导入 =================
 * 浏览器按 origin 隔离 localStorage / IndexedDB，换域名后本地票夹、足迹、照片不会自动过去。
 * 旧站（*.pages.dev）提供一键导出搬家包；新站（onerland.com/?migrate=1）读取同一文件恢复。
 * 全程在本机完成，不上传任何服务器。
 */
(function () {
  const NEW_ORIGIN = 'https://onerland.com';
  const DISMISS_KEY = 'onerland_domain_move_dismiss_v1';
  const DB_NAME = 'onerland_photo_album_v1';
  const DB_VERSION = 1;
  const STORE = 'photos';
  const host = String(location.hostname || '').toLowerCase();
  const isOldHost = /(^|\.)pages\.dev$/.test(host);
  const isNewHost = host === 'onerland.com' || host === 'www.onerland.com';

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function toast(msg) {
    if (typeof showToast === 'function') showToast(msg);
    else console.log(msg);
  }

  function openPhotoDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('当前浏览器不支持本地相册存储')); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('showId', 'showId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('本地相册打开失败'));
    });
  }

  async function readAllPhotos() {
    try {
      const db = await openPhotoDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => resolve(Array.from(req.result || []));
        req.onerror = () => reject(req.error || new Error('读取照片失败'));
      });
    } catch (e) {
      return [];
    }
  }

  async function writeAllPhotos(photos) {
    if (!Array.isArray(photos) || !photos.length) return 0;
    const db = await openPhotoDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      photos.forEach(photo => { if (photo && photo.id) store.put(photo); });
      tx.oncomplete = () => resolve(photos.length);
      tx.onerror = () => reject(tx.error || new Error('写入照片失败'));
      tx.onabort = () => reject(tx.error || new Error('写入照片被中止'));
    });
  }

  function collectLocal() {
    const data = {};
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || key.indexOf('onerland_') !== 0) continue;
        data[key] = localStorage.getItem(key);
      }
    } catch (e) { /* 隐私模式不可读 */ }
    return data;
  }

  async function exportDomainMigration() {
    let popup = null;
    try { popup = window.open('about:blank', '_blank'); } catch (e) { popup = null; }
    try {
      if (typeof showToast === 'function') showToast('📦 正在打包本机记录与照片，请稍候…');
      const local = collectLocal();
      const photos = await readAllPhotos();
      const payload = {
        app: 'onerland-domain-migration',
        version: 1,
        exportedAt: new Date().toISOString(),
        from: location.origin,
        localCount: Object.keys(local).length,
        photoCount: photos.length,
        local,
        photos
      };
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const d = new Date();
      const pad = n => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
      const fileName = `onerland-migration-${stamp}.json`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast(`✅ 已导出 ${Object.keys(local).length} 项记录、${photos.length} 张照片`);
      if (popup && !popup.closed) {
        setTimeout(() => { try { popup.location.href = `${NEW_ORIGIN}/?migrate=1`; } catch (e) { /* ignore */ } }, 600);
      } else {
        setTimeout(() => { try { window.open(`${NEW_ORIGIN}/?migrate=1`, '_blank'); } catch (e) { /* ignore */ } }, 400);
      }
    } catch (e) {
      if (popup && !popup.closed) { try { popup.close(); } catch (err) { /* ignore */ } }
      toastError(`搬家包导出失败：${e && e.message ? e.message : '未知错误'}`, 5000);
    }
  }
  window.exportDomainMigration = exportDomainMigration;

  async function importDomainMigrationFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      let payload = null;
      try { payload = JSON.parse(text); } catch (e) { payload = null; }
      if (!payload || payload.app !== 'onerland-domain-migration' || !payload.local || typeof payload.local !== 'object') {
        toastError('❌ 这不是有效的 ONERLAND 搬家包，请选择旧站导出的 onerland-migration-*.json', 5000);
        return;
      }
      const localEntries = Object.entries(payload.local).filter(([k, v]) => k.indexOf('onerland_') === 0 && typeof v === 'string');
      const photos = Array.isArray(payload.photos) ? payload.photos : [];
      if (!localEntries.length && !photos.length) {
        toastError('❌ 搬家包里没有可恢复的数据');
        return;
      }
      if (!await confirmModal(`将恢复 ${localEntries.length} 项本机记录、${photos.length} 张照片（同名记录以搬家包为准）。继续吗？`, { okText: "恢复", danger: false })) return;
      localEntries.forEach(([k, v]) => {
        try { localStorage.setItem(k, v); } catch (e) { /* 超限时跳过单条 */ }
      });
      await writeAllPhotos(photos);
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
      showToast('搬家完成，正在刷新…之后请直接访问 onerland.com', 'success', 1500);
      setTimeout(() => location.reload(), 1600);
    } catch (e) {
      toastError(`导入失败：${e && e.message ? e.message : '文件读取异常'}`, 5000);
    }
  }
  window.importDomainMigrationFile = importDomainMigrationFile;

  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch (e) { /* ignore */ }
    document.querySelectorAll('#domain-move-banner, #domain-import-banner').forEach(el => el.remove());
  }
  window.dismissDomainMoveBanner = dismiss;

  function bannerShell(inner, id, tone) {
    const el = document.createElement('div');
    el.id = id;
    el.className = `domain-move-banner${tone === 'import' ? ' is-import' : ''}`;
    el.innerHTML = inner;
    document.body.appendChild(el);
  }

  function mountOldBanner() {
    let dismissed = '';
    try { dismissed = localStorage.getItem(DISMISS_KEY) || ''; } catch (e) { /* ignore */ }
    if (dismissed === '1' || document.getElementById('domain-move-banner')) return;
    bannerShell(`
      <div class="domain-move-copy">
        <strong>🚚 本站已启用新域名 onerland.com</strong>
        <span>旧地址的票夹、足迹、照片不会自动过去。请先导出搬家包，再到新站导入。</span>
      </div>
      <div class="domain-move-actions">
        <button type="button" class="domain-move-primary" onclick="exportDomainMigration()">📦 导出并前往新站</button>
        <a class="domain-move-link" href="${NEW_ORIGIN}${location.pathname}${location.search}${location.hash}">直接去新站 ↗</a>
        <button type="button" class="domain-move-later" onclick="dismissDomainMoveBanner()">稍后</button>
      </div>`, 'domain-move-banner');
  }

  function mountImportBanner() {
    if (document.getElementById('domain-import-banner')) return;
    bannerShell(`
      <div class="domain-move-copy">
        <strong>📦 从旧站搬家</strong>
        <span>选择刚在旧地址导出的 <code>onerland-migration-*.json</code>，恢复本机票夹、足迹与照片。</span>
      </div>
      <div class="domain-move-actions">
        <label class="domain-move-primary" for="domain-migrate-file">选择搬家包</label>
        <input id="domain-migrate-file" type="file" accept="application/json,.json" class="hidden" onchange="importDomainMigrationFile(this.files && this.files[0])" />
        <button type="button" class="domain-move-later" onclick="dismissDomainMoveBanner()">跳过</button>
      </div>`, 'domain-import-banner', 'import');
  }

  function boot() {
    if (isOldHost) mountOldBanner();
    else if (isNewHost && /(?:^|&)migrate=1(?:&|$)/.test(location.search.replace(/^\?/, ''))) mountImportBanner();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
