/* ================= 📷 演出相册：纯本地批量导入 + EXIF 自动归类 ================= */
// 全部在浏览器端完成：照片不上传任何服务器，压缩后的缩略图存入 IndexedDB。
// 依据拍摄时间（exifr 读 DateTimeOriginal）与站内演出日期区间匹配，自动归入对应场次。
(function () {
  const DB_NAME = 'onerland_photo_album_v1';
  const DB_VERSION = 1;
  const STORE = 'photos';
  const EXIFR_CDN = 'https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/lite.umd.js';
  function vendorUrls(name, ver, file) {
    if (window.ONER_LIB) return ONER_LIB.buildUrls(name, ver, file);
    return [`https://registry.npmmirror.com/${name}/${ver}/files/${file}`, `https://unpkg.zhimg.com/${name}@${ver}/${file}`, `https://cdn.jsdelivr.net/npm/${name}@${ver}/${file}`];
  }
  function loadScriptFallback(urls, check) {
    if (window.ONER_LIB) return ONER_LIB.loadScriptFallback(urls, null).then(() => check && check());
    return new Promise((resolve, reject) => {
      let i = 0;
      const next = () => {
        if (check && check()) return resolve(check());
        if (i >= urls.length) return reject(new Error('组件加载失败'));
        const s = document.createElement('script'); s.src = urls[i++]; s.async = true;
        s.onload = () => resolve(check ? check() : true);
        s.onerror = () => { s.remove(); next(); };
        document.head.appendChild(s);
      };
      next();
    });
  }
  const THUMB_MAX = 480;
  const FULL_MAX = 1600;
  const IMPORT_BATCH_LIMIT = 20;

  let dbPromise = null;
  let exifrPromise = null;
  let photoCountCache = null;
  let globalPhotoTotal = 0;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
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
    }).catch(err => {
      dbPromise = null;
      if (window.OnerObserver && typeof window.OnerObserver.report === 'function') {
        window.OnerObserver.report('idb', 'photo_album_open_failed', { error: err && err.message ? err.message : 'open_error' });
      }
      throw err;
    });
    return dbPromise;
  }

  async function withStore(mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      try { result = fn(store); } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function allPhotos() {
    try {
      const db = await openDb();
      const tx = db.transaction(STORE, 'readonly');
      return await reqToPromise(tx.objectStore(STORE).getAll()) || [];
    } catch (e) {
      if (window.OnerObserver && typeof window.OnerObserver.report === 'function') {
        window.OnerObserver.report('idb', 'photo_album_read_failed', { error: e && e.message ? e.message : 'read_error' });
      }
      return [];
    }
  }

  // 短 TTL 缓存：足迹档案里每张卡片都会按日期查一次照片，避免反复全表扫描 IndexedDB
  const albumReadCache = { at: 0, list: [] };
  const ALBUM_READ_TTL = 1200;
  function invalidateAlbumReadCache() {
    albumReadCache.at = 0;
    albumReadCache.list = [];
  }
  async function albumPhotoPool() {
    const now = Date.now();
    if (albumReadCache.list.length && now - albumReadCache.at < ALBUM_READ_TTL) return albumReadCache.list;
    const list = await allPhotos();
    albumReadCache.list = list;
    albumReadCache.at = now;
    return list;
  }


  async function addPhoto(record) {
    await withStore('readwrite', store => store.put(record));
    photoCountCache = null;
    invalidateAlbumReadCache();
  }

  async function deletePhoto(id) {
    await withStore('readwrite', store => store.delete(id));
    photoCountCache = null;
    invalidateAlbumReadCache();
  }

  async function refreshPhotoTotal() {
    const list = await allPhotos();
    globalPhotoTotal = list.length;
    return globalPhotoTotal;
  }
  window.getFootprintPhotoTotal = () => globalPhotoTotal;
  window.refreshFootprintPhotoTotal = refreshPhotoTotal;

  let albumDateBackfillSyncAt = 0;
  let albumDateBackfillRunning = false;
  async function backfillAlbumPhotoDates(options = {}) {
    const force = Boolean(options.force);
    const syncAt = Number((typeof AppState !== 'undefined' && AppState.lastTourSyncAt) || 0);
    if (albumDateBackfillRunning) return 0;
    if (!force && albumDateBackfillSyncAt === syncAt) return 0;
    albumDateBackfillSyncAt = syncAt;
    albumDateBackfillRunning = true;
    try {
      const pool = await albumPhotoPool();
      let changed = 0;
      for (const photo of pool) {
        if (!photo || !photo.showId) continue;
        if (validDateStr(photo.date) && validDateStr(photo.takenAt)) continue;
        const day = showDateForShowId(photo.showId, photo.date || photo.takenAt);
        if (!day) continue;
        photo.date = day;
        photo.takenAt = day;
        await addPhoto(photo);
        changed += 1;
      }
      if (changed) {
        invalidateAlbumReadCache();
        await refreshPhotoTotal();
        try {
          const updated = await albumPhotoPool();
          const created = autoLightFootprintsForAlbumPhotos(updated);
          const footprintPage = document.getElementById('view-footprint-page');
          if (footprintPage && !footprintPage.classList.contains('hidden')) {
            if (created && typeof renderFootprintPage === 'function') renderFootprintPage();
            else if (typeof renderFootprintMapAndList === 'function') renderFootprintMapAndList();
          }
        } catch (e) { /* 足迹刷新失败不影响日期修复 */ }
      }
      return changed;
    } finally {
      albumDateBackfillRunning = false;
    }
  }
  window.backfillAlbumPhotoDates = backfillAlbumPhotoDates;

  async function assignOrphanAlbumPhotos(photoIds, showId) {
    const idSet = new Set((Array.isArray(photoIds) ? photoIds : []).map(String));
    const selected = String(showId || '');
    if (!idSet.size || !selected) return 0;
    const day = showDateForShowId(selected, '');
    const pool = await albumPhotoPool();
    let changed = 0;
    for (const photo of pool) {
      if (!photo || !idSet.has(String(photo.id))) continue;
      photo.showId = selected;
      if (day) {
        photo.date = day;
        photo.takenAt = day;
      }
      await addPhoto(photo);
      changed += 1;
    }
    if (changed) {
      invalidateAlbumReadCache();
      await refreshPhotoTotal();
      try {
        const updated = await albumPhotoPool();
        const created = autoLightFootprintsForAlbumPhotos(updated);
        if (created && typeof renderFootprintPage === 'function') renderFootprintPage();
        else if (typeof renderFootprintMapAndList === 'function') renderFootprintMapAndList();
      } catch (e) { /* 足迹刷新失败不影响照片归属保存 */ }
    }
    return changed;
  }
  window.assignOrphanAlbumPhotos = assignOrphanAlbumPhotos;

  document.addEventListener('click', event => {
    const trigger = event.target && event.target.closest ? event.target.closest('[data-album-picker]') : null;
    if (!trigger) return;
    const type = trigger.dataset.albumPicker;
    if (type === 'batch') {
      openAlbumShowPicker({
        title: '批量指定这一组场次',
        onPick: id => assignAllUnmatchedPhotoAlbums(id)
      });
      return;
    }
    if (type === 'photo') {
      const photoId = trigger.dataset.photoId;
      openAlbumShowPicker({
        title: '为这张照片指定场次',
        onPick: id => assignPhotoAlbumDraftShow(photoId, id)
      });
      return;
    }
    if (type === 'orphan') {
      let ids = [];
      try { ids = JSON.parse(decodeURIComponent(trigger.dataset.orphanIds || '[]')); } catch (e) { ids = []; }
      openAlbumShowPicker({
        title: '为这组未归类照片指定场次',
        onPick: id => assignOrphanAlbumPhotos(ids, id).then(count => {
          if (count && typeof showToast === 'function') showToast(`已更新 ${count} 张照片的场次与日期`);
        }).catch(() => {
          if (typeof showToast === 'function') showToast('场次保存失败，请重试');
        })
      });
    }
  });

  // ================= EXIF =================
  function loadExifr() {
    if (window.exifr) return Promise.resolve(window.exifr);
    if (exifrPromise) return exifrPromise;
    exifrPromise = loadScriptFallback(['./assets/vendor/exifr-lite.umd.js'].concat(vendorUrls('exifr', '7.1.3', 'dist/lite.umd.js')), () => window.exifr || null)
      .catch(err => { exifrPromise = null; throw err; });
    return exifrPromise;
  }

  function isoDate(value) {
    if (!value) return '';
    const d = value instanceof Date ? value : new Date(value);
    if (isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async function readExifMeta(file) {
    const meta = { date: '', lat: null, lng: null };
    try {
      const exifr = await loadExifr();
      if (!exifr) throw new Error('no exifr');
      const data = await exifr.parse(file, { pick: ['DateTimeOriginal', 'CreateDate', 'GPSLatitude', 'GPSLongitude'] });
      if (data) {
        meta.date = isoDate(data.DateTimeOriginal || data.CreateDate);
        if (typeof data.latitude === 'number') meta.lat = data.latitude;
        else if (typeof data.GPSLatitude === 'number') meta.lat = data.GPSLatitude;
        if (typeof data.longitude === 'number') meta.lng = data.longitude;
        else if (typeof data.GPSLongitude === 'number') meta.lng = data.GPSLongitude;
      }
    } catch (e) { /* 无 EXIF / 库不可用：不再用下载/复制时间冒充拍摄时间 */ }
    // 很多相册转发/截图没有 EXIF，file.lastModified 往往是下载或另存时间，
    // 用它自动匹配会把 5 月的现场照错误归到今天，必须留空交给用户手选场次。
    return meta;
  }

  // ================= 场次匹配 =================
  // 🧰 纯工具模式：不读取任何 ONER 演出库，只认本机手填的足迹
  function albumToolModeOn() {
    try { return document.body.classList.contains('tool-mode'); } catch (e) { return false; }
  }

  function showRecords() {
    const toolMode = albumToolModeOn();
    const tickets = toolMode ? [] : (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : []);
    const archives = toolMode ? [] : (Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : []);
    // 手动添加的「足迹档案」也要参与匹配（如 2025-08-30 · 罗蒙环球乐园）
    const footprints = Array.isArray(AppState.footprints) ? AppState.footprints : [];
    const manual = footprints.filter(Boolean).map(f => ({
      title: f.title || '',
      city: f.city || '',
      venue: f.venue || '',
      show_date: String(f.date || '').slice(0, 10),
      showKey: f.showKey || '',
      manual: true
    }));
    return tickets.concat(archives, manual).filter(Boolean);
  }

  function showDateRange(row) {
    const start = String(row.show_date || row.showDate || row.date || '').slice(0, 10);
    const end = String(row.endDate || row.end_date || '').slice(0, 10) || start;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
    return { start, end: /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start ? end : start };
  }

  function showAlbumKey(row) {
    if (row.showKey) return String(row.showKey);
    const title = row.title || row.city || '演出';
    const date = String(row.show_date || row.showDate || row.date || '').slice(0, 10);
    return `${date}|${title}`;
  }

  function showIdOf(row) {
    const id = row.cloudId != null ? row.cloudId : row.id;
    return id == null || String(id).trim() === '' ? showAlbumKey(row) : String(id);
  }

  function listShowOptions() {
    const deduped = new Map();
    showRecords().forEach(row => {
      const range = showDateRange(row);
      const title = String(row.title || row.city || '演出').trim();
      const date = range ? range.start : '';
      const venue = String(row.venue || '').trim();
      // 云端场次与手动足迹会重复出现同一天同一场：按 日期+标题+场馆 合并，优先保留云端记录
      const dedupeKey = `${date}|${venue || title}`;
      const option = {
        id: showIdOf(row),
        albumKey: showAlbumKey(row),
        title,
        venue,
        date,
        endDate: range ? range.end : '',
        label: `${date || '日期待定'} · ${title}${venue ? ` · ${venue}` : ''}`,
        manual: Boolean(row.manual),
        cloud: row.cloudId != null
      };
      const prev = deduped.get(dedupeKey);
      const scoreOf = o => (o.manual ? 0 : 10) + (o.cloud ? 5 : 0) + Math.min(20, o.title.length / 4);
      if (!prev || scoreOf(option) > scoreOf(prev)) deduped.set(dedupeKey, option);
    });
    return Array.from(deduped.values()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function matchShowByDate(date) {
    if (!date) return null;
    const options = listShowOptions().filter(o => o.date);
    // 优先命中区间内（连开场次按 endDate 覆盖），同日多条时取首条
    const hit = options.find(o => date >= o.date && date <= (o.endDate || o.date));
    if (!hit) return null;
    // 多日场次：把命中日期一起带上，导入分组里能看出是「第几天」
    const days = albumDateSpan(hit.date, hit.endDate);
    if (days.length > 1 && days.includes(date)) {
      return Object.assign({}, hit, { id: `${hit.id}@${date}`, baseId: hit.id, day: date, date });
    }
    return hit;
  }

  // ================= HEIC / HEIF =================
  /* 苹果相机默认拍 HEIC：桌面 Chrome / Edge 自带解码器不认识它，
     所以这里只在「浏览器自己解不开」时，才懒加载一个 wasm 解码器转成 JPEG，
     Safari / 安卓系统能直接解的不会触发这段，不白白下载。 */
  const HEIC_CDN = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
  const HEIC_MIME = /^image\/(heic|heif)$/i;
  const HEIC_EXT = /\.(heic|heif)$/i;
  let heicLibPromise = null;
  function isHeicLike(file) {
    if (!file) return false;
    const mime = String(file.type || '').toLowerCase();
    if (HEIC_MIME.test(mime)) return true;
    return HEIC_EXT.test(String(file.name || ''));
  }
  function loadHeicLib() {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    if (heicLibPromise) return heicLibPromise;
    heicLibPromise = loadScriptFallback(['./assets/vendor/heic2any.min.js'].concat(vendorUrls('heic2any', '0.0.4', 'dist/heic2any.min.js')), () => window.heic2any || null)
      .catch(err => { heicLibPromise = null; throw err; });
    return heicLibPromise;
  }
  async function heicToJpegBlob(file) {
    const heic2any = await loadHeicLib();
    if (!heic2any || typeof heic2any !== 'function') throw new Error('HEIC 解码库不可用');
    const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92, multiple: false });
    const blob = Array.isArray(out) ? out[0] : out;
    if (!blob) throw new Error('HEIC 转换失败');
    return blob;
  }

  // ================= 图片压缩 =================
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      const timer = setTimeout(() => {
        URL.revokeObjectURL(url);
        reject(new Error('图片读取超时'));
      }, 30000);
      img.onload = () => { clearTimeout(timer); URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  function yieldToMain() {
    return new Promise(resolve => setTimeout(resolve, 0));
  }

  function setPhotoImportProgress(done, total, text) {
    const summary = document.getElementById('photo-album-import-summary');
    const bar = document.getElementById('photo-album-import-bar');
    const track = document.getElementById('photo-album-import-progress');
    if (track) track.hidden = false;
    if (bar) bar.style.width = `${total ? Math.min(100, Math.round(done / total * 100)) : 0}%`;
    if (summary) summary.textContent = text || `正在处理 ${done}/${total}…`;
  }

  function canvasToBlob(canvas, quality) {
    return new Promise(resolve => {
      if (canvas.toBlob) canvas.toBlob(blob => resolve(blob), 'image/jpeg', quality);
      else resolve(null);
    });
  }

  async function compressImage(file, maxSize, quality) {
    let img;
    try {
      img = await loadImage(file);
    } catch (e) {
      /* 浏览器解不开：大概率是 HEIC（Chrome / Edge / Firefox 无内置解码） */
      if (!isHeicLike(file)) throw e;
      const jpeg = await heicToJpegBlob(file);
      img = await loadImage(new File([jpeg], 'converted.jpg', { type: 'image/jpeg' }));
    }
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await canvasToBlob(canvas, quality);
    return blob || null;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  // ================= 导入弹窗 =================
  let importDraft = null;

  // 导入下拉专用：多日连开场次（如两天八周年、多日音乐节）拆成「第一天 / 第二天」两行，
  // 让照片能按天分别入库；单选后写入 baseId + 当天日期
  function listShowDayOptions() {
    const out = [];
    (listShowOptions() || []).forEach(o => {
      const days = albumDateSpan(o.date, o.endDate);
      if (days.length <= 1) { out.push(o); return; }
      days.forEach((day, idx) => {
        out.push(Object.assign({}, o, {
          id: `${o.id}@${day}`,
          baseId: o.id,
          day,
          date: day,
          endDate: day,
          label: `${day} · ${o.title}${o.venue ? ` · ${o.venue}` : ''}（第 ${idx + 1}/${days.length} 天）`
        }));
      });
    });
    return out;
  }
  window.listShowDayOptions = listShowDayOptions;

  function albumShowOptionsHtml(selected = '') {
    const current = String(selected || '');
    return `<option value="">选择场次…</option>` + listShowDayOptions().map(o => {
      const value = escapeTicketHtml(o.id);
      const label = escapeTicketHtml(o.label);
      return `<option value="${value}"${o.id === current ? ' selected' : ''}>${label}</option>`;
    }).join('');
  }
  window.albumShowOptionsHtml = albumShowOptionsHtml;

  // 长场次列表改为：年份快捷筛选 → 演出卡片 → 多日连开日期展开；搜索可跨年份直接定位
  let albumPickerState = null;
  function albumPickerShows() {
    const map = new Map();
    listShowDayOptions().forEach(o => {
      const base = o.baseId || splitDayShowId(o.id).showId;
      if (!map.has(base)) {
        map.set(base, {
          base,
          title: o.title || o.label || base,
          venue: o.venue || '',
          date: o.date || '',
          endDate: o.endDate || o.date || '',
          days: []
        });
      }
      const group = map.get(base);
      group.days.push(o);
      if (o.date && (!group.date || o.date < group.date)) group.date = o.date;
      if (o.endDate && o.endDate > group.endDate) group.endDate = o.endDate;
    });
    return Array.from(map.values()).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function ensureAlbumShowPicker() {
    let modal = document.getElementById('album-show-picker');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'album-show-picker';
    modal.className = 'album-picker-modal hidden';
    modal.innerHTML = `<div class="album-picker-panel" role="dialog" aria-modal="true" aria-label="选择演出场次">
      <div class="album-picker-head">
        <h3 id="album-picker-title">选择场次</h3>
        <button type="button" class="album-picker-close" data-picker-close aria-label="关闭">✕</button>
      </div>
      <div class="album-picker-search">
        <input id="album-picker-search" type="search" placeholder="搜索日期、城市或演出名" enterkeyhint="search" />
      </div>
      <div id="album-picker-years" class="album-picker-years"></div>
      <div id="album-picker-list" class="album-picker-list"></div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', event => {
      if (event.target === modal || event.target.closest('[data-picker-close]')) {
        closeAlbumShowPicker();
        return;
      }
      const pick = event.target.closest('[data-pick-id]');
      if (pick) {
        const id = pick.dataset.pickId;
        const callback = albumPickerState && albumPickerState.onPick;
        closeAlbumShowPicker();
        if (typeof callback === 'function') callback(id);
        return;
      }
      const toggle = event.target.closest('[data-toggle-days]');
      if (toggle && albumPickerState) {
        const base = toggle.dataset.toggleDays;
        if (albumPickerState.expandedBases.has(base)) albumPickerState.expandedBases.delete(base);
        else albumPickerState.expandedBases.add(base);
        renderAlbumShowPicker();
        return;
      }
      const yearBtn = event.target.closest('[data-picker-year]');
      if (yearBtn && albumPickerState) {
        albumPickerState.year = yearBtn.dataset.pickerYear;
        renderAlbumShowPicker();
      }
    });
    document.getElementById('album-picker-search').addEventListener('input', event => {
      if (!albumPickerState) return;
      albumPickerState.query = event.target.value.trim();
      renderAlbumShowPicker();
    });
    return modal;
  }

  function renderAlbumShowPicker() {
    const list = document.getElementById('album-picker-list');
    const yearBar = document.getElementById('album-picker-years');
    if (!list || !yearBar || !albumPickerState) return;
    const all = albumPickerShows();
    const query = albumPickerState.query.toLowerCase();
    const years = Array.from(new Set(all.map(g => String(g.date || '').slice(0, 4)).filter(Boolean))).sort().reverse();
    const currentYear = String(new Date().getFullYear());
    if (albumPickerState.year === 'auto') {
      albumPickerState.year = years.includes(currentYear) ? currentYear : 'all';
    }
    const filtered = all.filter(group => {
      if (albumPickerState.year !== 'all' && String(group.date || '').slice(0, 4) !== albumPickerState.year) return false;
      if (!query) return true;
      const haystack = [group.title, group.venue, group.date, group.endDate, group.days.map(d => d.label).join(' ')]
        .join(' ').toLowerCase();
      return haystack.includes(query);
    });
    yearBar.innerHTML = ['all', ...years].map(year => {
      const label = year === 'all' ? '全部' : `${year} 年`;
      const active = albumPickerState.year === year;
      return `<button type="button" class="album-picker-year${active ? ' is-active' : ''}" data-picker-year="${escapePhotoHtml(year)}">${label}</button>`;
    }).join('');
    if (!filtered.length) {
      list.innerHTML = `<div class="album-picker-empty">没有找到匹配场次，可换个关键词，或先在足迹页手动添加场次。</div>`;
      return;
    }
    list.innerHTML = filtered.map(group => {
      const dateText = group.date && group.endDate && group.endDate !== group.date
        ? `${group.date} ~ ${group.endDate}`
        : (group.date || '日期未设置');
      const expanded = Boolean(query) || albumPickerState.expandedBases.has(group.base);
      const selectedDay = group.days.find(day => day.id === albumPickerState.selected);
      const dayButtons = group.days.map(day => {
        const active = day.id === albumPickerState.selected;
        return `<button type="button" class="album-picker-day${active ? ' is-active' : ''}" data-pick-id="${escapePhotoHtml(day.id)}">
          <span>${escapePhotoHtml(day.label)}</span>${active ? '<b>✓</b>' : ''}
        </button>`;
      }).join('');
      return `<div class="album-picker-card${selectedDay ? ' is-selected' : ''}">
        <div class="album-picker-info">
          <div class="album-picker-title">${escapePhotoHtml(group.title)}</div>
          <div class="album-picker-meta">${escapePhotoHtml(dateText)}${group.venue ? ` · ${escapePhotoHtml(group.venue)}` : ''}</div>
        </div>
        ${group.days.length === 1
          ? `<button type="button" class="album-picker-select" data-pick-id="${escapePhotoHtml(group.days[0].id)}">${selectedDay ? '已选' : '选择'}</button>`
          : `<button type="button" class="album-picker-select" data-toggle-days="${escapePhotoHtml(group.base)}">${expanded ? '收起日期' : `选日期 · ${group.days.length} 天`}</button>`}
        ${group.days.length > 1 && expanded ? `<div class="album-picker-days">${dayButtons}</div>` : ''}
      </div>`;
    }).join('');
  }

  function openAlbumShowPicker(options = {}) {
    const modal = ensureAlbumShowPicker();
    albumPickerState = {
      title: options.title || '选择场次',
      selected: String(options.selected || ''),
      query: '',
      year: 'auto',
      expandedBases: new Set(),
      onPick: typeof options.onPick === 'function' ? options.onPick : null
    };
    const title = document.getElementById('album-picker-title');
    if (title) title.textContent = albumPickerState.title;
    const search = document.getElementById('album-picker-search');
    if (search) search.value = '';
    modal.classList.remove('hidden');
    renderAlbumShowPicker();
    setTimeout(() => { try { search && search.focus(); } catch (e) {} }, 80);
  }
  function closeAlbumShowPicker() {
    const modal = document.getElementById('album-show-picker');
    if (modal) modal.classList.add('hidden');
    albumPickerState = null;
  }
  window.openAlbumShowPicker = openAlbumShowPicker;
  window.closeAlbumShowPicker = closeAlbumShowPicker;

  function albumMatchNotice() {
    if (albumToolModeOn()) return '';
    const quotaBlocked = typeof window.isSupabaseQuotaBlocked === 'function' && window.isSupabaseQuotaBlocked();
    const cloudCount = (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets.length : 0)
      + (Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives.length : 0);
    if (quotaBlocked) {
      return '⚠️ 当前云端额度受限，场次仅来自本机缓存或手动足迹；若照片日期不在缓存场次中，请在下方手动指定。';
    }
    if (!cloudCount && AppState.showLoadError) {
      return '⚠️ 云端场次暂时未加载，当前仅可按本机足迹匹配；未匹配的照片可在下方手动指定场次。';
    }
    if (!listShowOptions().length) {
      return '⚠️ 当前没有可自动匹配的演出场次，请在下方为照片手动指定场次或日期。';
    }
    return '';
  }

  function ensureImportModal() {
    let modal = document.getElementById('photo-album-import-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'photo-album-import-modal';
    modal.className = 'photo-album-modal hidden';
    modal.innerHTML = `<div class="photo-album-modal-panel" role="dialog" aria-modal="true" aria-label="批量导入演出相册">
      <div class="photo-album-modal-head">
        <h3>📷 批量导入演出相册</h3>
        <button type="button" class="photo-album-close" onclick="closePhotoAlbumImport()" aria-label="关闭">✕</button>
      </div>
      <p class="photo-album-modal-note">全部在本机处理：读取照片拍摄时间后自动归类到对应演出场次，照片不会上传到任何服务器。</p>
      <p class="photo-album-modal-note">📷 每批最多选择 ${IMPORT_BATCH_LIMIT} 张；照片较多请分批导入，避免手机内存不足或系统相册选择器卡住。</p>
      <p class="photo-album-modal-note">💡 按照片拍摄日期自动匹配演出场次，导入后自动点亮对应城市足迹并在足迹地图「🖼️ 海报气泡」中显示现场缩略图。两天的连开场次（如八周年）可下拉选「第 1 天 / 第 2 天」分别入库。</p>
      <div id="photo-album-import-cloud-warning" class="photo-album-import-warning" hidden></div>
      <div id="photo-album-import-progress" class="photo-album-import-progress" hidden><span id="photo-album-import-bar"></span></div>
      <div id="photo-album-import-summary" class="photo-album-summary"></div>
      <div id="photo-album-import-groups" class="photo-album-groups"></div>
      <div class="photo-album-modal-actions">
        <button type="button" class="tour-action-btn" onclick="closePhotoAlbumImport()">取消</button>
        <button type="button" id="photo-album-import-confirm" class="tour-action-btn font-semibold" onclick="confirmPhotoAlbumImport()">确认入库</button>
      </div>
    </div>`;
    document.body.appendChild(modal);
    return modal;
  }

  function renderImportDraft() {
    const wrap = document.getElementById('photo-album-import-groups');
    const summary = document.getElementById('photo-album-import-summary');
    const cloudWarning = document.getElementById('photo-album-import-cloud-warning');
    if (!wrap || !importDraft) return;
    const notice = albumMatchNotice();
    if (cloudWarning) {
      cloudWarning.hidden = !notice;
      cloudWarning.textContent = notice;
    }
    const matchedShows = new Set(importDraft.filter(item => item.showId).map(item => String(item.showId)));
    const unmatched = importDraft.filter(item => !item.showId).length;
    if (summary) {
      summary.textContent = albumToolModeOn()
        ? `共 ${importDraft.length} 张照片${unmatched ? `（其中 ${unmatched} 张没读到拍摄时间，可按日期归入现场）` : ''}`
        : `已匹配到 ${matchedShows.size} 场演出 · 共 ${importDraft.length} 张照片${unmatched ? `（其中 ${unmatched} 张需手动指定场次）` : ''}`;
    }
    const options = listShowOptions();
    const dayOptions = listShowDayOptions();
    const labelOf = value => {
      const v = String(value || '');
      const base = v.includes('@') ? v.split('@')[0] : v;
      const hit = dayOptions.find(o => String(o.id) === v)
        || options.find(o => String(o.id) === base || String(o.albumKey) === base);
      return hit ? hit.label : (base || v);
    };
    const groups = new Map();
    importDraft.forEach(item => {
      const key = item.showId ? String(item.showId) : '__unmatched__';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    wrap.innerHTML = Array.from(groups.entries()).map(([key, items]) => {
      const label = key === '__unmatched__'
        ? '⚠️ 未能识别拍摄时间 / 场次'
        : labelOf(key);
      return `<div class="photo-album-group">
        <div class="photo-album-group-head">
          <span class="photo-album-group-title">${escapePhotoHtml(label)}</span>
          <span class="photo-album-group-count">${items.length} 张</span>
          ${key === '__unmatched__' ? `<button type="button" class="photo-album-pick-btn" title="把这一组照片一次性指定到场次" data-album-picker="batch">选择场次</button>` : ''}
        </div>
        <div class="photo-album-thumbs">
          ${items.map(item => `<div class="photo-album-thumb" title="${escapePhotoHtml(item.date || '无拍摄时间')}">
            <img src="${item.thumbUrl}" alt="待导入照片" loading="lazy" />
            ${key === '__unmatched__' ? `<button type="button" class="photo-album-thumb-pick" data-album-picker="photo" data-photo-id="${escapePhotoHtml(item.id)}">指定场次</button>` : `<span class="photo-album-thumb-date">${escapePhotoHtml(item.date || '')}</span>`}
          </div>`).join('')}
        </div>
      </div>`;
    }).join('') || '<p class="photo-album-empty">没有可导入的照片。</p>';
  }

  function escapePhotoHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  async function openPhotoAlbumImport(files) {
    const rawFiles = Array.from(files || []);
    const list = [];
    let rejectedReason = '';
    let rejectedCount = 0;
    for (const f of rawFiles) {
      if (!f) continue;
      if (isHeicLike(f)) {
        /* HEIC 不走全局白名单（那里只认 JPG/PNG/WebP/GIF），这里单独把关大小 */
        if (typeof f.size === 'number' && f.size > 15 * 1024 * 1024) {
          rejectedCount += 1;
          if (!rejectedReason) rejectedReason = '单张照片超过 15MB';
        } else if (typeof f.size === 'number' && f.size === 0) {
          rejectedCount += 1;
        } else {
          list.push(f);
        }
        continue;
      }
      if (typeof window.validateImageFile === 'function') {
        const check = window.validateImageFile(f, { maxSizeMB: 15 });
        if (!check.ok) {
          rejectedCount += 1;
          if (!rejectedReason) rejectedReason = check.reason;
          continue;
        }
      } else if (!/^image\//i.test(f.type || '')) {
        rejectedCount += 1;
        continue;
      }
      list.push(f);
    }
    if (!list.length) {
      if (typeof showToast === 'function') showToast(rejectedReason || '请选择 JPG / PNG / WebP / HEIC 格式的照片（单张 ≤ 15MB）');
      return;
    }
    if (rejectedCount > 0 && typeof showToast === 'function') {
      showToast(`已跳过 ${rejectedCount} 个不合规文件（${rejectedReason || '格式或大小超限'}）`);
    }
    if (list.length > IMPORT_BATCH_LIMIT) {
      if (typeof showToast === 'function') {
        showToast(`一次最多导入 ${IMPORT_BATCH_LIMIT} 张，请分批选择；本次未开始解析`);
      }
      return;
    }
    const modal = ensureImportModal();
    modal.classList.remove('hidden');
    importDraft = [];
    let parseFailed = 0;
    for (let i = 0; i < list.length; i += 1) {
      const file = list[i];
      setPhotoImportProgress(i, list.length, `正在解析 ${i + 1}/${list.length}：${String(file.name || '照片').slice(0, 28)}`);
      try {
        const meta = await readExifMeta(file);
        const matched = matchShowByDate(meta.date);
        const thumb = await compressImage(file, THUMB_MAX, 0.72);
        const thumbUrl = thumb ? await blobToDataUrl(thumb) : '';
        if (!thumbUrl) throw new Error('缩略图生成失败');
        importDraft.push({
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${i}`,
          file,
          date: meta.date,
          lat: meta.lat,
          lng: meta.lng,
          showId: matched ? matched.id : '',
          thumbUrl
        });
      } catch (e) {
        parseFailed += 1;
      }
      await yieldToMain();
    }
    const progressTrack = document.getElementById('photo-album-import-progress');
    if (progressTrack) progressTrack.hidden = true;
    if (!importDraft.length) {
      closePhotoAlbumImport();
      if (typeof showToast === 'function') showToast('未能读取所选照片，请换一张试试');
      return;
    }
    renderImportDraft();
    if (parseFailed > 0 && typeof showToast === 'function') {
      showToast(`已跳过 ${parseFailed} 张无法解析或超时的照片，其余可继续导入`);
    }
  }
  window.openPhotoAlbumImport = openPhotoAlbumImport;

  function pickPhotoAlbumFiles() {
    const input = document.getElementById('photo-album-file-input');
    if (!input) return;
    input.value = '';
    input.click();
  }
  window.pickPhotoAlbumFiles = pickPhotoAlbumFiles;

  function handlePhotoAlbumInput(input) {
    if (!input || !input.files || !input.files.length) return;
    const files = input.files;
    try {
      const result = openPhotoAlbumImport(files);
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          if (typeof showToast === 'function') {
            showToast('读取照片失败，请减少单次数量，或改用 JPG/PNG 后重试');
          }
        });
      }
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('读取照片失败，请减少单次数量后重试');
      }
    } finally {
      input.value = '';
    }
  }
  window.handlePhotoAlbumInput = handlePhotoAlbumInput;

  function assignAllUnmatchedPhotoAlbums(showId) {
    const id = String(showId || '');
    if (!id) return;
    const picked = splitDayShowId(id);
    let changed = 0;
    importDraft.forEach(item => {
      if (!item.showId) {
        item.showId = id;
        const fallbackDate = showDateForShowId(id, item.date);
        if (fallbackDate) item.date = fallbackDate;
        changed += 1;
      }
    });
    if (changed) renderImportDraft();
  }
  window.assignAllUnmatchedPhotoAlbums = assignAllUnmatchedPhotoAlbums;

  function assignPhotoAlbumDraftShow(photoId, showId) {
    if (!importDraft) return;
    const target = importDraft.find(item => item.id === photoId);
    if (!target) return;
    const value = String(showId || '');
    target.showId = value;
    // 选了场次后，即使照片没有 EXIF 日期，也用所选场次日期兜底；多日场次优先取具体日期
    const fallbackDate = showDateForShowId(value, target.date);
    if (fallbackDate) target.date = fallbackDate;
    renderImportDraft();
  }
  window.assignPhotoAlbumDraftShow = assignPhotoAlbumDraftShow;

  /** 「场次@日期」→ { showId, day } */
  function splitDayShowId(value) {
    const raw = String(value || '');
    if (!raw.includes('@')) return { showId: raw, day: '' };
    const [base, day] = raw.split('@');
    return { showId: base, day: /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? day : '' };
  }

  function validDateStr(value) {
    const d = String(value || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
  }

  /** 手动选择场次后，从具体日期、多日选项或单场日期中解析照片应归属的日期 */
  function showDateForShowId(showId, fallbackDate = '') {
    const raw = String(showId || '');
    const picked = splitDayShowId(raw);
    if (picked.day) return picked.day;
    const existing = validDateStr(fallbackDate);
    if (existing) return existing;
    const dayOptions = listShowDayOptions();
    const exact = dayOptions.find(o => String(o.id) === raw);
    if (exact && exact.date) return validDateStr(exact.date);
    const base = picked.showId;
    const hit = listShowOptions().find(o => String(o.id) === base || String(o.albumKey) === base);
    if (!hit) return '';
    // 多日连开且旧记录没有具体日期时，不能臆造第一天；需用户在分组里选择具体某天
    if (hit.endDate && hit.endDate !== hit.date) return '';
    return validDateStr(hit.date);
  }

  function closePhotoAlbumImport() {
    const modal = document.getElementById('photo-album-import-modal');
    if (modal) modal.classList.add('hidden');
    importDraft = null;
  }
  window.closePhotoAlbumImport = closePhotoAlbumImport;

  async function confirmPhotoAlbumImport() {
    if (!importDraft || !importDraft.length) return;
    const toolMode = albumToolModeOn();
    if (toolMode) {
      importDraft.forEach(item => {
        if (!item.showId) {
          const d = String(item.date || '').slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(d)) item.showId = `tool-${d}`;
        }
      });
    }
    const pending = importDraft.filter(item => item.showId);
    if (!pending.length) {
      if (typeof showToast === 'function') showToast(toolMode ? '这些照片没有拍摄时间，请先在缩略图上补充日期' : '请先为照片指定对应的演出场次');
      return;
    }
    const btn = document.getElementById('photo-album-import-confirm');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在保存…'; }
    let saved = 0;
    let saveFailed = 0;
    let quotaExceeded = false;
    const savedRecords = [];
    try {
      for (const item of pending) {
        const done = saved + saveFailed;
        setPhotoImportProgress(done, pending.length, `正在保存 ${done + 1}/${pending.length}…`);
        if (btn) btn.textContent = `⏳ 保存中 ${done + 1}/${pending.length}`;
        try {
          const full = await compressImage(item.file, FULL_MAX, 0.75);
          const fullUrl = full ? await blobToDataUrl(full) : item.thumbUrl;
          const picked = splitDayShowId(item.showId);
          const day = validDateStr(item.date) || showDateForShowId(item.showId, item.date);
          const record = {
            id: item.id,
            showId: picked.showId,
            date: day,
            lat: item.lat,
            lng: item.lng,
            takenAt: day,
            thumb: item.thumbUrl,
            full: fullUrl,
            createdAt: Date.now()
          };
          await addPhoto(record);
          savedRecords.push(record);
          saved += 1;
        } catch (e) {
          saveFailed += 1;
          const message = String(e && e.message || '');
          if (e && (e.name === 'QuotaExceededError' || /quota|storage/i.test(message))) {
            quotaExceeded = true;
            break;
          }
        }
        await yieldToMain();
      }
      if (!saveFailed) setPhotoImportProgress(pending.length, pending.length, `已处理 ${pending.length} 张`);
      await refreshPhotoTotal();
      // 该日期还没点亮足迹的，入库后立刻写进 AppState.footprints（仅存本机）
      let created = 0;
      try {
        const genericOpts = toolMode
          ? Array.from(new Set(savedRecords.map(r => String(r.date || '').slice(0, 10)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))))
            .map(d => ({ id: `tool-${d}`, albumKey: `tool-${d}`, title: '观演现场', venue: '', date: d, endDate: d }))
          : undefined;
        created = autoLightFootprintsForAlbumPhotos(savedRecords, genericOpts);
      } catch (e) { created = 0; }
      await refreshPhotoAlbumMapIndex();
      if (saveFailed > 0) {
        setPhotoImportProgress(saved + saveFailed, pending.length, `已保存 ${saved} 张，${saveFailed} 张失败`);
        if (typeof renderFootprintPage === 'function') renderFootprintPage();
        if (typeof showToast === 'function') {
          showToast(quotaExceeded
            ? `本地存储空间不足：已保存 ${saved} 张，请删除部分旧照片后重试剩余照片`
            : `已保存 ${saved} 张，${saveFailed} 张因图片读取或存储异常未入库，可重试`);
        }
        return;
      }
      closePhotoAlbumImport();
      if (typeof renderFootprintPage === 'function') renderFootprintPage();
      if (typeof renderFootprintMapAndList === 'function') {
        try { renderFootprintMapAndList(); } catch (e) { /* ignore */ }
      }
      if (typeof window.preloadFootprintAlbumPhotoMap === 'function') {
        try { window.preloadFootprintAlbumPhotoMap(window.getUnifiedFootprintList ? window.getUnifiedFootprintList() : AppState.footprints); } catch (e) { /* ignore */ }
      }
      if (typeof showToast === 'function') {
        showToast(created
          ? `📷 已把 ${saved} 张照片存入本机相册，并点亮 ${created} 场足迹`
          : `📷 已把 ${saved} 张照片存入本机演出相册`);
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '确认入库'; }
    }
  }
  window.confirmPhotoAlbumImport = confirmPhotoAlbumImport;

  // 有本地相册照片、但该日期还没点亮足迹的场次：自动补亮（按 YYYY-MM-DD 强匹配，可反复调用）
  function albumFootprintDates() {
    const set = new Set();
    (Array.isArray(AppState.footprints) ? AppState.footprints : []).forEach(f => {
      const d = String(f && f.date || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) set.add(d);
    });
    return set;
  }

  // 照片 → 对应场次：先按 showId / albumKey 精确命中，再按拍摄日期落在演出日期区间内
  function resolveShowForPhoto(photo, options) {
    const id = String((photo && photo.showId) || '');
    if (id) {
      const byId = (options || []).find(o => String(o.id) === id || String(o.albumKey) === id);
      if (byId) return byId;
    }
    const date = String((photo && (photo.date || photo.takenAt)) || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    return (options || []).find(o => o.date && date >= o.date && date <= (o.endDate || o.date)) || null;
  }

  function autoLightFootprintsForAlbumPhotos(list, options) {
    if (typeof recordFootprintFromShow !== 'function' || typeof findFootprintIndex !== 'function') return 0;
    const photos = Array.isArray(list) ? list : [];
    if (!photos.length) return 0;
    const opts = Array.isArray(options) && options.length ? options : listShowOptions();
    const litDates = albumFootprintDates();
    const handled = new Set();
    let created = 0;
    photos.forEach(p => {
      const date = String((p && (p.date || p.takenAt)) || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      if (litDates.has(date) || handled.has(date)) return;
      let show = resolveShowForPhoto(p, opts);
      // 找不到对应场次时也要给它一张卡片，否则照片入库后永远没有入口可看
      if (!show) show = { title: '观演现场', venue: '', date };
      if (!show || !show.title) return;
      const payload = {
        showKey: typeof buildShowKey === 'function' ? buildShowKey(show.venue || '', show.title || '') : '',
        title: show.title,
        date,
        venue: show.venue || ''
      };
      if (findFootprintIndex(payload) >= 0) {
        litDates.add(date);
        return;
      }
      try {
        recordFootprintFromShow(payload.title, date, payload.venue, albumToolModeOn() ? '观演' : 'ONER');
        litDates.add(date);
        handled.add(date);
        created += 1;
      } catch (e) { /* 单场失败忽略 */ }
    });
    return created;
  }
  window.autoLightFootprintsForAlbumPhotos = autoLightFootprintsForAlbumPhotos;

  // ================= 🗺️ 地图海报气泡：本地照片索引 =================
  const PIN_COVER_KEY = 'onerland_fp_pin_cover_v1';
  function readPinCoverMap() {
    try { return JSON.parse(localStorage.getItem(PIN_COVER_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writePinCoverMap(map) {
    try { localStorage.setItem(PIN_COVER_KEY, JSON.stringify(map || {})); } catch (e) { /* ignore */ }
  }

  // 从 IndexedDB 拉全部照片，建立 showKey -> { count, thumb, coverId } 索引并刷新地图气泡
  async function refreshPhotoAlbumMapIndex() {
    let list = [];
    try { list = await allPhotos(); } catch (e) { list = []; }
    const options = listShowOptions();
    const covers = readPinCoverMap();
    const index = {};
    options.forEach(o => {
      const keys = [String(o.id), String(o.albumKey)].filter(k => k && k !== 'undefined');
      const extra = [`${String(o.date || '').slice(0, 10)}|${o.title || ''}`];
      const accept = new Set(keys.concat(extra));
      const items = list.filter(p => accept.has(String(p.showId)));
      if (!items.length) return;
      const coverId = covers[keys[0]] || covers[keys[1]] || '';
      const coverPhoto = items.find(p => String(p.id) === String(coverId)) || items.find(p => p.thumb) || items[0];
      const info = { count: items.length, thumb: coverPhoto ? (coverPhoto.thumb || coverPhoto.full || '') : '', coverId: coverPhoto ? coverPhoto.id : '' };
      keys.concat(extra).forEach(k => { if (k) index[k] = info; });
    });
    window.photoAlbumShowIndex = index;
    if (typeof refreshFootprintMapPinBadges === 'function') {
      try { refreshFootprintMapPinBadges(); } catch (e) { /* ignore */ }
    }
    return index;
  }
  window.refreshPhotoAlbumMapIndex = refreshPhotoAlbumMapIndex;

  // 把某张照片设为该场演出在地图气泡上的封面（连开场次带上当天日期，按天独立）
  function setFootprintMapCover(photoId, showKey, dateStr) {
    const key = String(showKey || '');
    if (!key) return;
    const day = String(dateStr || '').slice(0, 10);
    const map = readPinCoverMap();
    map[key] = String(photoId);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) map[`${key}@${day}`] = String(photoId);
    writePinCoverMap(map);
    refreshPhotoAlbumMapIndex().then(() => {
      // 地图气泡封面缓存在 footprint-ui，需要一并重算才会立刻换成刚选的照片
      if (typeof window.preloadFootprintAlbumPhotoMap === 'function') {
        try {
          window.preloadFootprintAlbumPhotoMap(window.getUnifiedFootprintList ? window.getUnifiedFootprintList() : AppState.footprints);
        } catch (e) { /* ignore */ }
      }
      if (typeof showToast === 'function') showToast(day ? `📌 已设为 ${day.slice(5)} 地图封面` : '📌 已设为该场地图封面');
    }).catch(() => {});
  }
  window.setFootprintMapCover = setFootprintMapCover;

  // ================= 相册墙渲染 =================
  let albumWallsHydrating = false;
  async function hydrateFootprintAlbumWalls() {
    if (albumWallsHydrating) return;
    albumWallsHydrating = true;
    try {
      await hydrateFootprintAlbumWallsInner();
    } finally {
      albumWallsHydrating = false;
    }
  }

  async function hydrateFootprintAlbumWallsInner() {
    // 足迹页卡片优先交给 footprint-ui 的「日期强匹配」实现，避免两套逻辑互相覆盖
    if (typeof window.hydrateFootprintAlbumWallsByDate === 'function') {
      const list = (typeof window.getUnifiedFootprintList === 'function')
        ? window.getUnifiedFootprintList()
        : (Array.isArray(AppState.footprints) ? AppState.footprints : []);
      try { await refreshPhotoTotal(); } catch (e) { /* ignore */ }
      return window.hydrateFootprintAlbumWallsByDate(list);
    }
    const walls = Array.from(document.querySelectorAll('.fp-album-wall'));
    if (!walls.length) return;
    for (const wall of walls) {
      const showKey = String(wall.dataset.albumShow || '');
      const date = String(wall.dataset.albumDate || '').slice(0, 10);
      let items = [];
      try { items = await getAlbumPhotosByShow(showKey, date); } catch (e) { items = []; }
      if (!items.length) {
        wall.innerHTML = '';
        wall.classList.add('hidden');
        continue;
      }
      wall.classList.remove('hidden');
      wall.innerHTML = `<div class="fp-album-head"><span>📷 现场相册墙（共 ${items.length} 张）</span><span class="fp-album-count">仅存本机</span></div>
        <div class="fp-album-thumbs fp-album-grid">
          ${items.map(p => `<button type="button" class="fp-album-thumb" title="点击查看大图" onclick="openFootprintPhoto('${escapePhotoHtml(p.id)}')">
            <img src="${escapePhotoHtml(p.thumb || p.full || '')}" alt="演出现场照片" loading="lazy" />
            <span class="fp-album-del" role="button" tabindex="0" title="删除这张照片" onclick="event.stopPropagation(); deleteFootprintPhoto('${escapePhotoHtml(p.id)}')">✕</span>
          </button>`).join('')}
        </div>`;
    }
  }
  window.hydrateFootprintAlbumWalls = hydrateFootprintAlbumWalls;

  // ================= 🔗 按 showKey 精确 + 日期强匹配读取某场照片 =================
  // 供「足迹档案」卡片与「足迹地图」气泡共用：
  // 1) 先按 showKey（含云端 id / albumKey 别名）精确匹配；
  // 2) 再按 dateStr 前 10 位 YYYY-MM-DD 与照片拍摄日期模糊匹配；
  // 3) 两条路径命中的照片按 id 去重后按拍摄时间排序返回。
  // 多个日期区间内的所有天（连开场次 / 多日音乐节）
  function albumDateSpan(startStr, endStr) {
    const start = String(startStr || '').slice(0, 10);
    const end = String(endStr || '').slice(0, 10);
    const days = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return days;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) { days.push(start); return days; }
    const cur = new Date(`${start}T12:00:00`);
    const last = new Date(`${end}T12:00:00`);
    let guard = 0;
    while (cur <= last && guard < 60) {
      const pad = n => String(n).padStart(2, '0');
      days.push(`${cur.getFullYear()}-${pad(cur.getMonth() + 1)}-${pad(cur.getDate())}`);
      cur.setDate(cur.getDate() + 1);
      guard += 1;
    }
    return days.length ? days : [start];
  }

  // 某场演出的日期区间（云端连开场次带 endDate；找不到时退回单一日期）
  function albumRangeEndOf(showKey, dateStr) {
    const key = String(showKey || '');
    const date = String(dateStr || '').slice(0, 10);
    if (!key && !date) return '';
    try {
      const accept = albumAcceptKeysOf(key || date);
      const hit = (listShowOptions() || []).find(o => {
        const aliases = [String(o.id), String(o.albumKey), `${o.venue || ''}::${o.title || ''}`];
        if (aliases.some(a => a && accept.has(a))) return true;
        // 兜底：同一天 + 标题一致也算同一场（足迹卡片只有日期时）
        return date && String(o.date || '').slice(0, 10) === date && Boolean(o.endDate);
      });
      if (hit && hit.endDate) {
        const end = String(hit.endDate).slice(0, 10);
        if (!date || end > date) return end;
      }
    } catch (e) { /* ignore */ }
    return '';
  }
  window.albumRangeEndOf = albumRangeEndOf;

  async function getAlbumPhotosByShow(showKey, dateStr, rangeEndStr) {
    const key = String(showKey || '').trim();
    const date = String(dateStr || '').slice(0, 10);
    if (!key && !date) return [];
    let pool = [];
    try { pool = await albumPhotoPool(); } catch (e) { pool = []; }
    if (!pool.length) return [];
    const accept = key ? albumAcceptKeysOf(key) : new Set();
    const seen = new Set();
    const out = [];
    const push = p => {
      if (!p) return;
      const id = String(p.id || '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push(p);
    };
    // 连开场次（含多日音乐节）：传入 rangeEnd 时，区间内每一天的照片都算这一场
    const days = new Set(albumDateSpan(date, rangeEndStr));
    const dateMatches = p => {
      const d = String(p.date || p.takenAt || '').slice(0, 10);
      if (!date || !d) return true;
      return days.has(d);
    };
    if (key) pool.filter(p => accept.has(String(p.showId)) && dateMatches(p)).forEach(push);
    if (date) {
      pool.filter(p => days.has(String(p.date || p.takenAt || '').slice(0, 10))).forEach(push);
    }
    return out.sort((a, b) => String(a.takenAt || a.date || '').localeCompare(String(b.takenAt || b.date || '')));
  }
  window.getAlbumPhotosByShow = getAlbumPhotosByShow;

  function i0(items) {
    const first = (items || []).find(p => p.thumb);
    return first ? first.thumb : '';
  }

  function albumAcceptKeysOf(showKey) {
    const key = String(showKey || '');
    const accept = new Set([key]);
    if (!key) return accept;
    const norm = text => String(text || '').replace(/\s+/g, '').trim();
    const parseKey = value => {
      const v = String(value || '');
      if (!v) return {};
      if (v.includes('::')) {
        const parts = v.split('::');
        return { venue: norm(parts[0]), title: norm(parts.slice(1).join('::')) };
      }
      if (v.includes('|')) {
        const parts = v.split('|');
        return { date: norm(parts[0]).slice(0, 10), title: norm(parts.slice(1).join('|')) };
      }
      return { id: norm(v) };
    };
    const mine = parseKey(key);
    try {
      (listShowOptions() || []).forEach(o => {
        const aliases = [
          String(o.id),
          String(o.albumKey),
          `${norm(o.venue) || '未命名场馆'}::${norm(o.title)}`,
          `${String(o.date || '').slice(0, 10)}|${String(o.title || '').trim()}`
        ];
        const hit = aliases.some(a => {
          if (!a) return false;
          if (a === key) return true;
          const other = parseKey(a);
          // 云端 id 只认同一个 id；「场馆::标题」「日期|标题」则按标题 + 场馆/日期互认
          if (mine.id || other.id) return Boolean(mine.id && other.id && mine.id === other.id);
          if (!mine.title || !other.title || mine.title !== other.title) return false;
          if (mine.venue && other.venue) return mine.venue === other.venue;
          if (mine.date && other.date) return mine.date === other.date;
          return true;
        });
        if (!hit) return;
        aliases.forEach(a => { if (a) accept.add(a); });
      });
    } catch (e) { /* ignore */ }
    return accept;
  }

  // 足迹地图海报气泡 / 档案相册墙点击：直接看这一场的现场回忆相册墙
  let memoryWallIndex = 0;
  let memorySwipeDir = 0;
  let memoryTouch = null;

  // 大图灯箱：手机端左右滑动翻页（地图小气泡保持静态首图，不挂这些手势）
  function attachMemoryWallGestures(box) {
    if (!box || box.__fpGesturesReady) return;
    box.__fpGesturesReady = true;
    box.addEventListener('touchstart', event => {
      if (!window.__fpMemoryWall || !window.__fpMemoryWall.items || window.__fpMemoryWall.items.length < 2) return;
      if (event.touches && event.touches.length !== 1) return;
      const target = event.target;
      if (target && target.closest && target.closest('button, input, textarea')) return;
      const touch = event.touches[0];
      memoryTouch = { x: touch.clientX, y: touch.clientY };
    }, { passive: true });
    box.addEventListener('touchend', event => {
      if (!memoryTouch || !event.changedTouches || !event.changedTouches.length) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - memoryTouch.x;
      const dy = touch.clientY - memoryTouch.y;
      memoryTouch = null;
      if (Math.abs(dx) < 45 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;
      stepShowMemoryWall(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  document.addEventListener('keydown', event => {
    const box = document.getElementById('photo-album-lightbox');
    if (!box || box.classList.contains('hidden')) return;
    if (!window.__fpMemoryWall || !window.__fpMemoryWall.items || window.__fpMemoryWall.items.length < 2) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (typeof window.fpStoryModalIsOpen === 'function' && window.fpStoryModalIsOpen()) return;
    event.preventDefault();
    stepShowMemoryWall(event.key === 'ArrowRight' ? 1 : -1);
  });

  async function openShowMemoryWall(showKey, label, dateStr, explicitItems) {
    const date = String(dateStr || '').slice(0, 10);
    let items = [];
    if (Array.isArray(explicitItems)) {
      items = explicitItems.slice();
    } else {
      try { items = await getAlbumPhotosByShow(showKey, date); } catch (e) { items = []; }
    }
    let box = document.getElementById('photo-album-lightbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'photo-album-lightbox';
      box.className = 'photo-album-lightbox hidden';
      document.body.appendChild(box);
    }
    attachMemoryWallGestures(box);
    if (!items.length) {
      box.innerHTML = `<div class="fp-memory-wall" onclick="event.stopPropagation()">
        <div class="fp-memory-head"><strong>📷 ${escapePhotoHtml(label || '这场演出')}${date ? ` · ${escapePhotoHtml(date)}` : ''} · 现场相册墙</strong><button type="button" class="tour-action-btn tour-action-btn--mini" onclick="closeShowMemoryWall()">关闭</button></div>
        <p class="fp-memory-empty">这场还没有本地照片，点下面按钮把当天的照片导入进来（纯本机读取，不上传）。</p>
        <div class="fp-memory-tools">
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="event.stopPropagation(); pickPhotoAlbumFiles()">📷 追加导入照片</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="event.stopPropagation(); openTicketWallet()">🎟️ 看这场票根</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini fp-story-neu-btn" onclick="event.stopPropagation(); openFootprintStoryEditor('${escapePhotoHtml(showKey || '')}','${escapePhotoHtml(date)}','','','${escapePhotoHtml(label || '')}')">${typeof window.fpHasShowStory === 'function' && window.fpHasShowStory(showKey) ? '📖 现场回忆' : '✍️ 现场回忆'}</button>
        </div>
      </div>`;
      box.classList.remove('hidden');
      return;
    }
    memoryWallIndex = 0;
    renderShowMemoryWall(items, label, showKey, date);
    box.classList.remove('hidden');
  }
  window.openShowMemoryWall = openShowMemoryWall;

  function closeShowMemoryWall() {
    const box = document.getElementById('photo-album-lightbox');
    if (box) box.classList.add('hidden');
  }
  window.closeShowMemoryWall = closeShowMemoryWall;

  function renderShowMemoryWall(items, label, showKey, dateStr) {
    const box = document.getElementById('photo-album-lightbox');
    if (!box || !items.length) return;
    if (memoryWallIndex < 0) memoryWallIndex = items.length - 1;
    if (memoryWallIndex >= items.length) memoryWallIndex = 0;
    const cur = items[memoryWallIndex];
    const date = String(dateStr || '').slice(0, 10);
    const swipeClass = memorySwipeDir > 0 ? 'is-swipe-next' : memorySwipeDir < 0 ? 'is-swipe-prev' : '';
    memorySwipeDir = 0;
    box.innerHTML = `<div class="fp-memory-wall" onclick="event.stopPropagation()">
      <div class="fp-memory-head">
        <strong>📷 ${escapePhotoHtml(label || cur.showTitle || '现场回忆')}</strong>
        <span class="fp-memory-count">${memoryWallIndex + 1} / ${items.length}</span>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="closeShowMemoryWall()">关闭</button>
      </div>
      <div class="fp-memory-stage">
        <button type="button" class="fp-memory-nav" aria-label="上一张" onclick="stepShowMemoryWall(-1)">‹</button>
        <img class="${swipeClass}" src="${escapePhotoHtml(cur.full || cur.thumb)}" alt="演出现场照片大图" />
        <button type="button" class="fp-memory-nav" aria-label="下一张" onclick="stepShowMemoryWall(1)">›</button>
      </div>
      <div class="fp-memory-tools">
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="setFootprintMapCover('${escapePhotoHtml(cur.id)}','${escapePhotoHtml(String(showKey || ''))}','${escapePhotoHtml(date)}')">📌 设为地图封面</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="deleteShowMemoryPhoto('${escapePhotoHtml(cur.id)}')">🗑️ 删除这张</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="pickPhotoAlbumFiles()">📷 追加导入</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="openTicketWallet()">🎟️ 看这场票根</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini fp-story-neu-btn" onclick="openFootprintStoryEditor('${escapePhotoHtml(String(showKey || ''))}','${escapePhotoHtml(date)}','','','${escapePhotoHtml(String(label || ''))}')">${typeof window.fpHasShowStory === 'function' && window.fpHasShowStory(showKey) ? '📖 现场回忆' : '✍️ 现场回忆'}</button>
      </div>
    </div>`;
    window.__fpMemoryWall = { items, label, showKey, date };
  }

  function stepShowMemoryWall(step) {
    const state = window.__fpMemoryWall;
    if (!state || !state.items || state.items.length < 2) return;
    memorySwipeDir = step > 0 ? 1 : -1;
    memoryWallIndex += step;
    if (memoryWallIndex < 0) memoryWallIndex = state.items.length - 1;
    if (memoryWallIndex >= state.items.length) memoryWallIndex = 0;
    renderShowMemoryWall(state.items, state.label, state.showKey, state.date);
  }
  window.stepShowMemoryWall = stepShowMemoryWall;

  async function deleteShowMemoryPhoto(id) {
    if (!await confirmModal('删除这张照片？仅从本机删除，无法恢复。', { okText: "删除", danger: true })) return;
    await deletePhoto(id);
    const state = window.__fpMemoryWall;
    if (!state || (!state.showKey && !state.date)) return;
    memoryWallIndex = Math.max(0, memoryWallIndex - 1);
    await openShowMemoryWall(state.showKey, state.label, state.date);
    if (typeof renderFootprintPage === 'function') {
      try { renderFootprintPage(); } catch (e) { /* ignore */ }
    }
  }
  window.deleteShowMemoryPhoto = deleteShowMemoryPhoto;

  async function openFootprintPhoto(id) {
    const list = await allPhotos();
    const photo = list.find(p => String(p.id) === String(id));
    if (!photo) return;
    let box = document.getElementById('photo-album-lightbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'photo-album-lightbox';
      box.className = 'photo-album-lightbox hidden';
      box.onclick = () => box.classList.add('hidden');
      document.body.appendChild(box);
    }
    attachMemoryWallGestures(box);
    // 单图预览不参与相册翻页，避免沿用上一次回忆墙的状态
    window.__fpMemoryWall = null;
    box.innerHTML = `<img src="${photo.full || photo.thumb}" alt="演出照片大图" />`;
    box.classList.remove('hidden');
  }
  window.openFootprintPhoto = openFootprintPhoto;

  async function deleteFootprintPhoto(id) {
    if (!await confirmModal('删除这张照片？仅从本机删除，无法恢复。', { okText: "删除", danger: true })) return;
    await deletePhoto(id);
    await refreshPhotoTotal();
    await hydrateFootprintAlbumWalls();
    try { await refreshPhotoAlbumMapIndex(); } catch (e) { /* ignore */ }
    if (typeof window.preloadFootprintAlbumPhotoMap === 'function') {
      try { window.preloadFootprintAlbumPhotoMap(window.getUnifiedFootprintList ? window.getUnifiedFootprintList() : AppState.footprints); } catch (e) { /* ignore */ }
    }
    if (typeof renderFootprintPage === 'function') {
      // 同步刷新卡片上的照片计数（不打断滚动）
      const cards = document.querySelectorAll('.fp-album-wall');
      if (!cards.length) renderFootprintPage();
    }
    if (typeof refreshPostcardIfOpen === 'function') refreshPostcardIfOpen();
    if (typeof showToast === 'function') showToast('已删除本机照片');
  }
  window.deleteFootprintPhoto = deleteFootprintPhoto;

  // ================= 🗑️ 相册多选批量删除 =================
  const albumSel = { active: false, ids: new Set() };

  function albumSelThumbs() {
    return Array.from(document.querySelectorAll('.fp-album-thumb[data-album-photo-id]'));
  }

  function albumSelEnsureBar() {
    let bar = document.getElementById('fp-album-selbar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'fp-album-selbar';
    bar.className = 'fp-album-selbar hidden';
    bar.innerHTML = `<span class="fp-album-selbar-count" id="fp-album-selbar-count">已选 0 张</span>
      <span class="fp-album-selbar-actions">
        <button type="button" class="fp-album-selbar-btn" data-album-sel="all">全选</button>
        <button type="button" class="fp-album-selbar-btn is-danger" data-album-sel="delete">删除</button>
        <button type="button" class="fp-album-selbar-btn" data-album-sel="cancel">取消</button>
      </span>`;
    document.body.appendChild(bar);
    bar.addEventListener('click', event => {
      const btn = event.target.closest ? event.target.closest('[data-album-sel]') : null;
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      const act = btn.dataset.albumSel;
      if (act === 'cancel') exitAlbumSelect();
      else if (act === 'all') toggleAlbumSelectAll();
      else if (act === 'delete') deleteSelectedAlbumPhotos();
    });
    return bar;
  }

  function albumSelSync() {
    albumSelThumbs().forEach(thumb => {
      const id = String(thumb.dataset.albumPhotoId || '');
      thumb.classList.toggle('is-selected', albumSel.ids.has(id));
    });
    const count = document.getElementById('fp-album-selbar-count');
    if (count) count.textContent = albumSel.ids.size ? `已选 ${albumSel.ids.size} 张` : '请选择照片';
    const allBtn = document.querySelector('#fp-album-selbar [data-album-sel="all"]');
    const thumbs = albumSelThumbs();
    const allOn = thumbs.length > 0 && albumSel.ids.size >= thumbs.length;
    if (allBtn) allBtn.textContent = allOn ? '取消全选' : '全选';
    const delBtn = document.querySelector('#fp-album-selbar [data-album-sel="delete"]');
    if (delBtn) delBtn.disabled = albumSel.ids.size === 0;
  }

  function enterAlbumSelect() {
    albumSel.active = true;
    albumSel.ids.clear();
    document.body.classList.add('album-selecting');
    const bar = albumSelEnsureBar();
    bar.classList.remove('hidden');
    albumSelSync();
    // 通知相册墙铺开折叠的照片，保证「全选」不漏
    document.dispatchEvent(new CustomEvent('onerland:album-select-mode', { detail: { active: true } }));
  }
  window.enterAlbumSelect = enterAlbumSelect;

  function exitAlbumSelect() {
    albumSel.active = false;
    albumSel.ids.clear();
    document.body.classList.remove('album-selecting');
    const bar = document.getElementById('fp-album-selbar');
    if (bar) bar.classList.add('hidden');
    albumSelSync();
    document.dispatchEvent(new CustomEvent('onerland:album-select-mode', { detail: { active: false } }));
  }
  window.exitAlbumSelect = exitAlbumSelect;

  function toggleAlbumSelectAll() {
    const thumbs = albumSelThumbs();
    const ids = thumbs.map(t => String(t.dataset.albumPhotoId || '')).filter(Boolean);
    const allOn = ids.length > 0 && albumSel.ids.size >= ids.length;
    albumSel.ids = new Set(allOn ? [] : ids);
    albumSelSync();
  }
  window.toggleAlbumSelectAll = toggleAlbumSelectAll;

  async function deleteSelectedAlbumPhotos() {
    const ids = Array.from(albumSel.ids);
    if (!ids.length) return;
    if (!await confirmModal(`删除已选的 ${ids.length} 张照片？仅从本机删除，无法恢复。`, { okText: "删除", danger: true })) return;
    let done = 0;
    for (const id of ids) {
      try { await deletePhoto(id); done += 1; } catch (e) { /* 单张失败不影响其余 */ }
    }
    exitAlbumSelect();
    await refreshPhotoTotal();
    await hydrateFootprintAlbumWalls();
    try { await refreshPhotoAlbumMapIndex(); } catch (e) { /* ignore */ }
    if (typeof window.preloadFootprintAlbumPhotoMap === 'function') {
      try { window.preloadFootprintAlbumPhotoMap(window.getUnifiedFootprintList ? window.getUnifiedFootprintList() : AppState.footprints); } catch (e) { /* ignore */ }
    }
    if (typeof refreshPostcardIfOpen === 'function') refreshPostcardIfOpen();
    if (typeof showToast === 'function') showToast(done ? `已删除 ${done} 张本机照片` : '删除失败，请重试');
  }
  window.deleteSelectedAlbumPhotos = deleteSelectedAlbumPhotos;

  // 进入/退出多选：墙头的「多选」按钮（两处相册墙共用）
  document.addEventListener('click', event => {
    const btn = event.target && event.target.closest ? event.target.closest('[data-album-select-toggle]') : null;
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    if (albumSel.active) exitAlbumSelect();
    else enterAlbumSelect();
  });

  // 多选态下点缩略图只切换勾选，不再打开大图灯箱
  document.addEventListener('click', event => {
    if (!albumSel.active) return;
    const thumb = event.target && event.target.closest ? event.target.closest('.fp-album-thumb[data-album-photo-id]') : null;
    if (!thumb) return;
    event.preventDefault();
    event.stopPropagation();
    const id = String(thumb.dataset.albumPhotoId || '');
    if (!id) return;
    if (albumSel.ids.has(id)) albumSel.ids.delete(id);
    else albumSel.ids.add(id);
    thumb.classList.toggle('is-selected', albumSel.ids.has(id));
    albumSelSync();
  }, true);

  // EXIF 匹配/存储能力对外开放，便于其它模块统计
  window.photoAlbumShowKeyOf = showAlbumKey;
  window.getAllLocalAlbumPhotos = allPhotos;

  document.addEventListener('DOMContentLoaded', () => {
    refreshPhotoTotal().catch(() => {});
    refreshPhotoAlbumMapIndex().catch(() => {});
    // 已有本地照片但对应日期还没点亮足迹的：在足迹页可见时补亮一次
    albumPhotoPool().then(list => {
      if (!Array.isArray(list) || !list.length) return;
      const page = document.getElementById('view-footprint-page');
      if (!page || page.classList.contains('hidden')) return;
      const created = autoLightFootprintsForAlbumPhotos(list);
      if (created && typeof renderFootprintPage === 'function') renderFootprintPage();
    }).catch(() => {});
  });
  document.addEventListener('onerland:tour-data-loaded', () => {
    backfillAlbumPhotoDates().catch(() => {});
  });
})();
