/* ================= 📷 演出相册：纯本地批量导入 + EXIF 自动归类 ================= */
// 全部在浏览器端完成：照片不上传任何服务器，压缩后的缩略图存入 IndexedDB。
// 依据拍摄时间（exifr 读 DateTimeOriginal）与站内演出日期区间匹配，自动归入对应场次。
(function () {
  const DB_NAME = 'onerland_photo_album_v1';
  const DB_VERSION = 1;
  const STORE = 'photos';
  const EXIFR_CDN = 'https://cdn.jsdelivr.net/npm/exifr/dist/lite.umd.js';
  const THUMB_MAX = 480;
  const FULL_MAX = 1600;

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
    }).catch(err => { dbPromise = null; throw err; });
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
      return [];
    }
  }

  async function photosOfShow(showId) {
    const list = await allPhotos();
    return list.filter(p => String(p.showId) === String(showId))
      .sort((a, b) => String(a.takenAt || '').localeCompare(String(b.takenAt || '')));
  }

  async function addPhoto(record) {
    await withStore('readwrite', store => store.put(record));
    photoCountCache = null;
  }

  async function deletePhoto(id) {
    await withStore('readwrite', store => store.delete(id));
    photoCountCache = null;
  }

  async function refreshPhotoTotal() {
    const list = await allPhotos();
    globalPhotoTotal = list.length;
    return globalPhotoTotal;
  }
  window.getFootprintPhotoTotal = () => globalPhotoTotal;
  window.refreshFootprintPhotoTotal = refreshPhotoTotal;

  // ================= EXIF =================
  function loadExifr() {
    if (window.exifr) return Promise.resolve(window.exifr);
    if (exifrPromise) return exifrPromise;
    exifrPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = EXIFR_CDN;
      script.async = true;
      script.onload = () => resolve(window.exifr || null);
      script.onerror = () => reject(new Error('EXIF 解析库加载失败（可离线手动选择场次）'));
      document.head.appendChild(script);
    }).catch(err => { exifrPromise = null; throw err; });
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
    } catch (e) { /* 无 EXIF / 库不可用时退回文件时间 */ }
    if (!meta.date && file.lastModified) meta.date = isoDate(new Date(file.lastModified));
    return meta;
  }

  // ================= 场次匹配 =================
  function showRecords() {
    const tickets = Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [];
    const archives = Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : [];
    // 手动添加的「我的观演足迹档案」也要参与匹配（如 2025-08-30 · 罗蒙环球乐园）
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
    return showRecords().map(row => {
      const range = showDateRange(row);
      const title = String(row.title || row.city || '演出').trim();
      const date = range ? range.start : '';
      return {
        id: showIdOf(row),
        albumKey: showAlbumKey(row),
        title,
        date,
        endDate: range ? range.end : '',
        label: `${date || '日期待定'} · ${title}`
      };
    }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function matchShowByDate(date) {
    if (!date) return null;
    const options = listShowOptions().filter(o => o.date);
    // 优先命中区间内（连开场次按 endDate 覆盖），同日多条时取首条
    const hit = options.find(o => date >= o.date && date <= (o.endDate || o.date));
    return hit || null;
  }

  // ================= 图片压缩 =================
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, quality) {
    return new Promise(resolve => {
      if (canvas.toBlob) canvas.toBlob(blob => resolve(blob), 'image/jpeg', quality);
      else resolve(null);
    });
  }

  async function compressImage(file, maxSize, quality) {
    const img = await loadImage(file);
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
    if (!wrap || !importDraft) return;
    const matchedShows = new Set(importDraft.filter(item => item.showId).map(item => String(item.showId)));
    const unmatched = importDraft.filter(item => !item.showId).length;
    if (summary) {
      summary.textContent = `已匹配到 ${matchedShows.size} 场演出 · 共 ${importDraft.length} 张照片${unmatched ? `（其中 ${unmatched} 张需手动指定场次）` : ''}`;
    }
    const options = listShowOptions();
    const optionHtml = (selected) => `<option value="">选择演出场次</option>` + options.map(o =>
      `<option value="${escapePhotoHtml(o.id)}" ${String(selected) === String(o.id) ? 'selected' : ''}>${escapePhotoHtml(o.label)}</option>`
    ).join('');
    const groups = new Map();
    importDraft.forEach(item => {
      const key = item.showId ? String(item.showId) : '__unmatched__';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    wrap.innerHTML = Array.from(groups.entries()).map(([key, items]) => {
      const label = key === '__unmatched__'
        ? '⚠️ 未能识别拍摄时间 / 场次'
        : (options.find(o => String(o.id) === key) || {}).label || key;
      return `<div class="photo-album-group">
        <div class="photo-album-group-head">
          <span class="photo-album-group-title">${escapePhotoHtml(label)}</span>
          <span class="photo-album-group-count">${items.length} 张</span>
        </div>
        <div class="photo-album-thumbs">
          ${items.map(item => `<div class="photo-album-thumb" title="${escapePhotoHtml(item.date || '无拍摄时间')}">
            <img src="${item.thumbUrl}" alt="待导入照片" loading="lazy" />
            ${key === '__unmatched__' ? `<select class="photo-album-thumb-select" onchange="assignPhotoAlbumDraftShow('${item.id}', this.value)">${optionHtml(item.showId)}</select>` : `<span class="photo-album-thumb-date">${escapePhotoHtml(item.date || '')}</span>`}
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
    const list = Array.from(files || []).filter(f => f && /^image\//i.test(f.type || ''));
    if (!list.length) {
      if (typeof showToast === 'function') showToast('请选择照片文件（支持多选）');
      return;
    }
    if (typeof showToast === 'function') showToast(`正在本地解析 ${list.length} 张照片的拍摄时间…`);
    importDraft = [];
    for (const file of list) {
      try {
        const meta = await readExifMeta(file);
        const matched = matchShowByDate(meta.date);
        const thumb = await compressImage(file, THUMB_MAX, 0.72);
        const thumbUrl = thumb ? await blobToDataUrl(thumb) : '';
        if (!thumbUrl) continue;
        importDraft.push({
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          date: meta.date,
          lat: meta.lat,
          lng: meta.lng,
          showId: matched ? matched.id : '',
          thumbUrl
        });
      } catch (e) { /* 单张失败不影响其它照片 */ }
    }
    if (!importDraft.length) {
      if (typeof showToast === 'function') showToast('未能读取所选照片，请换一张试试');
      return;
    }
    const modal = ensureImportModal();
    modal.classList.remove('hidden');
    renderImportDraft();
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
    if (!input || !input.files) return;
    openPhotoAlbumImport(input.files);
  }
  window.handlePhotoAlbumInput = handlePhotoAlbumInput;

  function assignPhotoAlbumDraftShow(photoId, showId) {
    if (!importDraft) return;
    const target = importDraft.find(item => item.id === photoId);
    if (!target) return;
    target.showId = String(showId || '');
    renderImportDraft();
  }
  window.assignPhotoAlbumDraftShow = assignPhotoAlbumDraftShow;

  function closePhotoAlbumImport() {
    const modal = document.getElementById('photo-album-import-modal');
    if (modal) modal.classList.add('hidden');
    importDraft = null;
  }
  window.closePhotoAlbumImport = closePhotoAlbumImport;

  async function confirmPhotoAlbumImport() {
    if (!importDraft || !importDraft.length) return;
    const pending = importDraft.filter(item => item.showId);
    if (!pending.length) {
      if (typeof showToast === 'function') showToast('请先为照片指定对应的演出场次');
      return;
    }
    const btn = document.getElementById('photo-album-import-confirm');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在保存…'; }
    let saved = 0;
    try {
      for (const item of importDraft) {
        if (!item.showId) continue;
        try {
          const full = await compressImage(item.file, FULL_MAX, 0.75);
          const fullUrl = full ? await blobToDataUrl(full) : item.thumbUrl;
          await addPhoto({
            id: item.id,
            showId: String(item.showId),
            date: item.date || '',
            lat: item.lat,
            lng: item.lng,
            takenAt: item.date || '',
            thumb: item.thumbUrl,
            full: fullUrl,
            createdAt: Date.now()
          });
          saved += 1;
        } catch (e) { /* 单张失败继续 */ }
      }
      await refreshPhotoTotal();
      await refreshPhotoAlbumMapIndex();
      closePhotoAlbumImport();
      if (typeof renderFootprintPage === 'function') renderFootprintPage();
      if (typeof renderFootprintMapAndList === 'function') {
        try { renderFootprintMapAndList(); } catch (e) { /* ignore */ }
      }
      if (typeof showToast === 'function') showToast(`📷 已把 ${saved} 张照片存入本机演出相册`);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '确认入库'; }
    }
  }
  window.confirmPhotoAlbumImport = confirmPhotoAlbumImport;

  // 有本地相册照片但还没点亮足迹的场次：自动补亮，保证在观演足迹列表里能显示相册墙
  let albumAutoLightDone = false;
  function autoLightFootprintsForAlbumPhotos(list, options) {
    if (albumAutoLightDone) return 0;
    albumAutoLightDone = true;
    if (typeof recordFootprintFromShow !== 'function' || typeof findFootprintIndex !== 'function') return 0;
    const hasPhoto = new Set((list || []).map(p => String(p.showId || '')));
    if (!hasPhoto.size) return 0;
    let created = 0;
    (options || []).forEach(o => {
      const keys = [String(o.id), String(o.albumKey)];
      if (!keys.some(k => hasPhoto.has(k))) return;
      const payload = {
        showKey: typeof buildShowKey === 'function' ? buildShowKey(o.venue || '', o.title || '') : '',
        title: o.title || '演出',
        date: String(o.date || '').slice(0, 10),
        venue: o.venue || ''
      };
      if (findFootprintIndex(payload) >= 0) return;
      try {
        recordFootprintFromShow(payload.title, payload.date, payload.venue, 'ONER');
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

  // 把某张照片设为该场演出在地图气泡上的封面
  function setFootprintMapCover(photoId, showKey) {
    const key = String(showKey || '');
    if (!key) return;
    const map = readPinCoverMap();
    map[key] = String(photoId);
    try {
      (listShowOptions() || []).forEach(o => {
        if (String(o.id) === key || String(o.albumKey) === key || `${String(o.date || '').slice(0, 10)}|${o.title || ''}` === key) {
          map[String(o.id)] = String(photoId);
          map[String(o.albumKey)] = String(photoId);
        }
      });
    } catch (e) { /* ignore */ }
    writePinCoverMap(map);
    refreshPhotoAlbumMapIndex().then(() => {
      if (typeof showToast === 'function') showToast('📌 已设为该场地图封面');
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
    const walls = Array.from(document.querySelectorAll('.fp-album-wall'));
    if (!walls.length) return;
    const list = await allPhotos();
    globalPhotoTotal = list.length;
    // 相册墙用 showKey 标记，照片用云端 id / showKey 标记：两种键都要能对上
    const options = listShowOptions();
    const keyAlias = new Map();
    options.forEach(o => {
      keyAlias.set(String(o.id), [String(o.id), String(o.albumKey)]);
      keyAlias.set(String(o.albumKey), [String(o.id), String(o.albumKey)]);
    });
    // 有照片但没点亮足迹的场次自动补亮（渲染一次足迹列表）
    const created = autoLightFootprintsForAlbumPhotos(list, options);
    if (created && typeof renderFootprintPage === 'function') {
      setTimeout(() => { try { renderFootprintPage(); } catch (e) { /* ignore */ } }, 0);
      return;
    }
    // 建立 showKey -> { count, thumb } 索引，供足迹地图海报气泡角标与封面使用
    try { await refreshPhotoAlbumMapIndex(); } catch (e) { window.photoAlbumShowIndex = window.photoAlbumShowIndex || {}; }
    walls.forEach(wall => {
      const showKey = String(wall.dataset.albumShow || '');
      const accept = new Set([showKey, ...(keyAlias.get(showKey) || [])]);
      const items = list.filter(p => accept.has(String(p.showId)));
      if (!items.length) {
        wall.innerHTML = '';
        wall.classList.add('hidden');
        return;
      }
      wall.classList.remove('hidden');
      wall.innerHTML = `<div class="fp-album-head"><span>📷 演出回忆相册墙</span><span class="fp-album-count">${items.length} 张 · 仅存本机</span></div>
        <div class="fp-album-thumbs">
          ${items.map(p => `<button type="button" class="fp-album-thumb" title="点击查看大图" onclick="openFootprintPhoto('${escapePhotoHtml(p.id)}')">
            <img src="${p.thumb}" alt="演出照片" loading="lazy" />
            <span class="fp-album-del" role="button" tabindex="0" title="删除这张照片" onclick="event.stopPropagation(); deleteFootprintPhoto('${escapePhotoHtml(p.id)}')">✕</span>
          </button>`).join('')}
        </div>`;
    });
  }
  window.hydrateFootprintAlbumWalls = hydrateFootprintAlbumWalls;

  function i0(items) {
    const first = (items || []).find(p => p.thumb);
    return first ? first.thumb : '';
  }

  function albumAcceptKeysOf(showKey) {
    const key = String(showKey || '');
    const accept = new Set([key]);
    try {
      (listShowOptions() || []).forEach(o => {
        if (String(o.id) === key || String(o.albumKey) === key) {
          accept.add(String(o.id));
          accept.add(String(o.albumKey));
        }
      });
    } catch (e) { /* ignore */ }
    return accept;
  }

  // 足迹地图海报气泡点击：直接看这一场的现场回忆相册墙
  let memoryWallIndex = 0;
  async function openShowMemoryWall(showKey, label) {
    const accept = albumAcceptKeysOf(showKey);
    const list = await allPhotos();
    const items = list.filter(p => accept.has(String(p.showId)));
    let box = document.getElementById('photo-album-lightbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'photo-album-lightbox';
      box.className = 'photo-album-lightbox hidden';
      document.body.appendChild(box);
    }
    if (!items.length) {
      box.innerHTML = `<div class="fp-memory-wall" onclick="event.stopPropagation()">
        <div class="fp-memory-head"><strong>📷 ${escapePhotoHtml(label || '这场演出')} · 现场回忆相册墙</strong><button type="button" class="tour-action-btn tour-action-btn--mini" onclick="closeShowMemoryWall()">关闭</button></div>
        <p class="fp-memory-empty">这场还没有本地照片，点下面按钮把当天的照片导入进来（纯本机读取，不上传）。</p>
        <div class="fp-memory-tools">
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="event.stopPropagation(); pickPhotoAlbumFiles()">📷 追加导入照片</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="event.stopPropagation(); openTicketWallet()">🎟️ 看这场票根</button>
        </div>
      </div>`;
      box.classList.remove('hidden');
      return;
    }
    memoryWallIndex = 0;
    renderShowMemoryWall(items, label, showKey);
    box.classList.remove('hidden');
  }
  window.openShowMemoryWall = openShowMemoryWall;

  function closeShowMemoryWall() {
    const box = document.getElementById('photo-album-lightbox');
    if (box) box.classList.add('hidden');
  }
  window.closeShowMemoryWall = closeShowMemoryWall;

  function renderShowMemoryWall(items, label, showKey) {
    const box = document.getElementById('photo-album-lightbox');
    if (!box || !items.length) return;
    if (memoryWallIndex < 0) memoryWallIndex = items.length - 1;
    if (memoryWallIndex >= items.length) memoryWallIndex = 0;
    const cur = items[memoryWallIndex];
    box.innerHTML = `<div class="fp-memory-wall" onclick="event.stopPropagation()">
      <div class="fp-memory-head">
        <strong>📷 ${escapePhotoHtml(label || cur.showTitle || '现场回忆')}</strong>
        <span class="fp-memory-count">${memoryWallIndex + 1} / ${items.length}</span>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="closeShowMemoryWall()">关闭</button>
      </div>
      <div class="fp-memory-stage">
        <button type="button" class="fp-memory-nav" aria-label="上一张" onclick="stepShowMemoryWall(-1)">‹</button>
        <img src="${escapePhotoHtml(cur.full || cur.thumb)}" alt="演出现场照片大图" />
        <button type="button" class="fp-memory-nav" aria-label="下一张" onclick="stepShowMemoryWall(1)">›</button>
      </div>
      <div class="fp-memory-tools">
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="setFootprintMapCover('${escapePhotoHtml(cur.id)}','${escapePhotoHtml(String(showKey || ''))}')">📌 设为地图封面</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="deleteShowMemoryPhoto('${escapePhotoHtml(cur.id)}')">🗑️ 删除这张</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="pickPhotoAlbumFiles()">📷 追加导入</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="openTicketWallet()">🎟️ 看这场票根</button>
      </div>
    </div>`;
    window.__fpMemoryWall = { items, label, showKey };
  }

  function stepShowMemoryWall(step) {
    const state = window.__fpMemoryWall;
    if (!state || !state.items) return;
    memoryWallIndex += step;
    renderShowMemoryWall(state.items, state.label, state.showKey);
  }
  window.stepShowMemoryWall = stepShowMemoryWall;

  async function deleteShowMemoryPhoto(id) {
    if (typeof confirm === 'function' && !confirm('删除这张照片？仅从本机删除，无法恢复。')) return;
    await deletePhoto(id);
    const state = window.__fpMemoryWall;
    if (!state || !state.showKey) return;
    await openShowMemoryWall(state.showKey, state.label);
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
    box.innerHTML = `<img src="${photo.full || photo.thumb}" alt="演出照片大图" />`;
    box.classList.remove('hidden');
  }
  window.openFootprintPhoto = openFootprintPhoto;

  async function deleteFootprintPhoto(id) {
    if (typeof confirm === 'function' && !confirm('删除这张照片？仅从本机删除，无法恢复。')) return;
    await deletePhoto(id);
    await refreshPhotoTotal();
    await hydrateFootprintAlbumWalls();
    if (typeof renderFootprintPage === 'function') {
      // 同步刷新卡片上的照片计数（不打断滚动）
      const cards = document.querySelectorAll('.fp-album-wall');
      if (!cards.length) renderFootprintPage();
    }
    if (typeof refreshPostcardIfOpen === 'function') refreshPostcardIfOpen();
    if (typeof showToast === 'function') showToast('已删除本机照片');
  }
  window.deleteFootprintPhoto = deleteFootprintPhoto;

  // EXIF 匹配/存储能力对外开放，便于其它模块统计
  window.photoAlbumShowKeyOf = showAlbumKey;

  document.addEventListener('DOMContentLoaded', () => {
    refreshPhotoTotal().catch(() => {});
    refreshPhotoAlbumMapIndex().catch(() => {});
  });
})();
