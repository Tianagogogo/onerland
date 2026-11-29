(function () {
  const STORAGE_KEY = 'onerland_collection_v1';
  const CATEGORIES = [
    { id: 'card', label: '🃏 小卡', short: '小卡', icon: '🃏' },
    { id: 'doll', label: '🧸 棉花娃', short: '棉花娃', icon: '🧸' },
    { id: 'badge', label: '📌 吧唧/立牌', short: '吧唧/立牌', icon: '📌' },
    { id: 'support', label: '🧣 应援物', short: '应援物', icon: '🧣' },
    { id: 'other', label: '📦 其他周边', short: '其他周边', icon: '📦' }
  ];
  const MEMBERS = [
    { id: 'yueyue', label: '岳岳', color: '#9C73EF' },
    { id: 'muziyang', label: '木子洋', color: '#F90092' },
    { id: 'lingchao', label: '灵超', color: '#32B5E1' },
    { id: 'group', label: '团款', color: '#DD0514' }
  ];
  const STATUSES = [
    { id: 'owned', label: '✅ 已拥有', short: '已拥有' },
    { id: 'wanted', label: '🔍 求收缺物', short: '求收' },
    { id: 'selling', label: '🔄 待出回血', short: '待出' },
    { id: 'sold', label: '❌ 已售出', short: '已售出' }
  ];
  const CAT_MAP = Object.fromEntries(CATEGORIES.map(item => [item.id, item]));
  const MEMBER_MAP = Object.fromEntries(MEMBERS.map(item => [item.id, item]));
  const STATUS_MAP = Object.fromEntries(STATUSES.map(item => [item.id, item]));

  const state = {
    data: { version: 1, items: [], meta: { exportTitle: '', exportContact: '' }, updatedAt: 0 },
    filters: { status: 'all', category: 'all', member: 'all' },
    editingId: null,
    pendingImage: '',
    imageBusy: false,
    imageToken: 0,
    lastCanvasDataUrl: ''
  };

  const $ = id => document.getElementById(id);
  const modal = $('collection-modal');
  const grid = $('collection-grid');
  const editorModal = $('collection-editor-modal');
  const form = $('collection-form');
  const previewModal = $('collection-preview-modal');
  const previewImg = $('collection-preview-img');
  if (!modal || !grid || !editorModal || !form || !previewModal || !previewImg) return;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function num(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function int(value, min, max, fallback) {
    const n = Math.round(num(value, fallback || 0));
    return Math.min(max, Math.max(min, n));
  }
  function money(value) {
    const n = Math.max(0, num(value, 0));
    return n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  }
  function yuan(value) {
    const n = num(value, 0);
    return `${n < 0 ? '-¥' : '¥'}${money(Math.abs(n))}`;
  }
  function uid() {
    return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }
  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function toast(message, isError) {
    if (isError && typeof window.toastError === 'function') return window.toastError(message);
    if (typeof window.showToast === 'function') return window.showToast(message);
    console.log(message);
  }

  function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const status = STATUS_MAP[raw.status] ? raw.status : 'owned';
    const category = CAT_MAP[raw.category] ? raw.category : 'other';
    const member = MEMBER_MAP[raw.member] ? raw.member : 'group';
    const name = String(raw.name || '').trim().slice(0, 60) || '未命名藏品';
    let qty = int(raw.qty, 0, 9999, 0);
    let soldQty = int(raw.soldQty, 0, 9999, 0);
    let acquiredQty = int(raw.acquiredQty, 0, 9999, 0);
    if (status === 'sold') {
      if (!soldQty) soldQty = Math.max(1, qty);
      qty = 0;
      acquiredQty = Math.max(acquiredQty, soldQty);
    } else if (status === 'wanted') {
      acquiredQty = 0;
      soldQty = 0;
    } else {
      if (!qty) qty = 1;
      acquiredQty = Math.max(acquiredQty, qty + soldQty);
    }
    const image = typeof raw.image === 'string' && /^data:image\/(?:jpeg|png|webp);base64,/i.test(raw.image) && raw.image.length < 2000000 ? raw.image : '';
    const id = String(raw.id || uid()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || uid();
    const createdAt = int(raw.createdAt, 1, 9999999999999, Date.now());
    const updatedAt = int(raw.updatedAt, 1, 9999999999999, createdAt);
    return {
      id,
      name,
      category,
      member,
      status,
      qty,
      acquiredQty,
      soldQty,
      buyPrice: Math.max(0, num(raw.buyPrice, 0)),
      sellPrice: Math.max(0, num(raw.sellPrice, 0)),
      note: String(raw.note || '').slice(0, 240),
      image,
      createdAt,
      updatedAt
    };
  }

  function loadData() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) return;
      state.data.items = parsed.items.map(normalizeItem).filter(Boolean);
      state.data.meta = {
        exportTitle: String(parsed.meta && parsed.meta.exportTitle || '').slice(0, 80),
        exportContact: String(parsed.meta && parsed.meta.exportContact || '').slice(0, 80)
      };
      state.data.updatedAt = int(parsed.updatedAt, 1, 9999999999999, Date.now());
    } catch (e) {
      console.warn('收藏数据读取失败', e);
    }
  }

  function saveData(showError) {
    state.data.version = 1;
    state.data.updatedAt = Date.now();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
      return true;
    } catch (e) {
      if (showError !== false) toast('本地空间不足，建议先导出备份或删除部分带图片的条目', true);
      return false;
    }
  }

  function memberColor(item) {
    const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
    if (member.id === 'group') {
      try {
        if (typeof ARTIST_COLORS !== 'undefined') {
          const config = ARTIST_COLORS['ONER'] || ARTIST_COLORS['团款'];
          if (config && config.hex) return config.hex;
        }
      } catch (e) { /* fallback below */ }
    }
    return member.color;
  }

  function itemQty(item) {
    return item.status === 'sold' ? Math.max(1, item.soldQty || 0) : Math.max(0, item.qty || 0);
  }

  function totals() {
    let owned = 0;
    let wanted = 0;
    let selling = 0;
    let buy = 0;
    let recovered = 0;
    state.data.items.forEach(item => {
      if (item.status === 'owned' || item.status === 'selling') owned += item.qty;
      if (item.status === 'wanted') wanted += item.qty;
      if (item.status === 'selling') selling += item.qty;
      if (item.status !== 'wanted') buy += item.buyPrice * (item.acquiredQty || item.qty || 0);
      recovered += item.sellPrice * (item.soldQty || 0);
    });
    return { owned, wanted, selling, net: buy - recovered };
  }

  function filteredItems() {
    return state.data.items
      .filter(item => state.filters.status === 'all' || item.status === state.filters.status)
      .filter(item => state.filters.category === 'all' || item.category === state.filters.category)
      .filter(item => state.filters.member === 'all' || item.member === state.filters.member)
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  function renderStats() {
    const data = totals();
    const set = (id, value) => { const node = $(id); if (node) node.textContent = value; };
    set('collection-stat-owned', String(data.owned));
    set('collection-stat-wanted', String(data.wanted));
    set('collection-stat-selling', String(data.selling));
    set('collection-stat-net', yuan(data.net));
  }

  function cardPrice(item) {
    const qty = itemQty(item);
    if (item.status === 'selling' && item.sellPrice > 0) return `¥${money(item.sellPrice)} ×${qty}`;
    if (item.status === 'selling') return `待定价 ×${qty}`;
    if (item.status === 'sold' && item.sellPrice > 0) return `¥${money(item.sellPrice)} ×${qty}`;
    return '';
  }

  function renderCard(item) {
    const category = CAT_MAP[item.category] || CAT_MAP.other;
    const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
    const status = STATUS_MAP[item.status] || STATUS_MAP.owned;
    const color = memberColor(item);
    const qty = itemQty(item);
    const price = cardPrice(item);
    const sold = item.status === 'sold';
    const wanted = item.status === 'wanted';
    const canAdjust = !sold && !wanted && item.qty > 0;
    return `<article class="collection-card is-${esc(item.status)}" data-id="${esc(item.id)}">
      <div class="collection-card-media">
        ${item.image ? `<img src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy">` : `<div class="collection-placeholder">${category.icon}</div>`}
        <div class="collection-card-badges">
          <span class="collection-badge is-category">${esc(category.short)}</span>
          <span class="collection-badge is-member" style="color:${color};background:${color}18;border-color:${color}55">${esc(member.label)}</span>
        </div>
        ${price ? `<span class="collection-price-tag">${esc(price)}</span>` : ''}
        ${sold ? '<span class="collection-sold-stamp"><b>已出</b><small>SOLD</small></span>' : ''}
      </div>
      <div class="collection-card-body">
        <h4 title="${esc(item.name)}">${esc(item.name)}</h4>
        <div class="collection-card-meta">${esc(status.short)} · ×${qty}</div>
        ${item.note ? `<p class="collection-card-note" title="${esc(item.note)}">${esc(item.note)}</p>` : ''}
        <div class="collection-card-actions">
          ${canAdjust ? `<button type="button" data-collection-action="minus" data-id="${esc(item.id)}" title="库存 -1">−1</button>` : ''}
          ${canAdjust ? `<button type="button" class="is-sell" data-collection-action="sold" data-id="${esc(item.id)}" title="一键标为已售出">售出</button>` : ''}
          <button type="button" data-collection-action="edit" data-id="${esc(item.id)}" title="编辑条目" aria-label="编辑 ${esc(item.name)}">✎</button>
        </div>
      </div>
    </article>`;
  }

  function renderGrid() {
    const items = filteredItems();
    if (!state.data.items.length) {
      grid.innerHTML = `<div class="collection-empty">
        <div class="collection-empty-icon">🎒</div>
        <h3>盘点箱还是空的</h3>
        <p>把小卡、棉花娃、吧唧、立牌和应援物都收进来。图片只压缩保存在当前浏览器，不上传服务器。</p>
        <button type="button" data-collection-action="add">＋ 录入第一件藏品</button>
      </div>`;
      return;
    }
    if (!items.length) {
      grid.innerHTML = `<div class="collection-empty">
        <div class="collection-empty-icon">🔎</div>
        <h3>没有匹配的条目</h3>
        <p>换一个状态、品类或成员标签试试。</p>
        <button type="button" data-collection-action="reset-filters">清除筛选</button>
      </div>`;
      return;
    }
    grid.innerHTML = items.map(renderCard).join('');
  }

  function syncFilterControls() {
    const status = $('collection-filter-status');
    const category = $('collection-filter-category');
    const member = $('collection-filter-member');
    if (status) status.value = state.filters.status;
    if (category) category.value = state.filters.category;
    if (member) member.value = state.filters.member;
  }

  function syncExportFields() {
    const title = $('collection-export-title');
    const contact = $('collection-export-contact');
    if (title) title.value = state.data.meta.exportTitle || '';
    if (contact) contact.value = state.data.meta.exportContact || '';
  }

  function renderAll() {
    renderStats();
    renderGrid();
  }

  function openCollectionModal() {
    syncFilterControls();
    syncExportFields();
    renderAll();
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeCollectionModal() {
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  }

  function updateImagePreview() {
    const wrap = $('collection-image-preview-wrap');
    const img = $('collection-image-preview');
    if (!wrap || !img) return;
    if (state.pendingImage) {
      img.src = state.pendingImage;
      wrap.classList.remove('hidden');
    } else {
      img.removeAttribute('src');
      wrap.classList.add('hidden');
    }
  }

  function openCollectionEditor(id) {
    const item = id ? state.data.items.find(entry => entry.id === id) : null;
    state.editingId = item ? item.id : null;
    state.pendingImage = item ? item.image : '';
    state.imageBusy = false;
    state.imageToken += 1;
    form.reset();
    const name = $('collection-name');
    const category = $('collection-category');
    const member = $('collection-member');
    const status = $('collection-status');
    const qty = $('collection-qty');
    const buy = $('collection-buy-price');
    const sell = $('collection-sell-price');
    const note = $('collection-note');
    const title = $('collection-editor-title');
    const del = $('collection-delete-btn');
    if (category) category.value = item ? item.category : 'card';
    if (member) member.value = item ? item.member : 'group';
    if (status) status.value = item ? item.status : 'owned';
    if (name) name.value = item ? item.name : '';
    if (qty) qty.value = item ? String(item.status === 'sold' ? Math.max(1, item.soldQty) : item.qty) : '1';
    if (buy) buy.value = item && item.buyPrice ? String(item.buyPrice) : '';
    if (sell) sell.value = item && item.sellPrice ? String(item.sellPrice) : '';
    if (note) note.value = item ? item.note : '';
    if (title) title.textContent = item ? '编辑藏品' : '新增藏品';
    if (del) del.classList.toggle('hidden', !item);
    const file = $('collection-image-input');
    if (file) file.value = '';
    const fileNote = $('collection-image-status');
    if (fileNote) fileNote.textContent = '自动压缩至宽 280px · JPEG 0.7';
    updateImagePreview();
    editorModal.classList.remove('hidden');
    editorModal.setAttribute('aria-hidden', 'false');
    window.setTimeout(() => { if (name) name.focus(); }, 30);
  }

  function closeCollectionEditor() {
    editorModal.classList.add('hidden');
    editorModal.setAttribute('aria-hidden', 'true');
    state.editingId = null;
    state.pendingImage = '';
    state.imageBusy = false;
    state.imageToken += 1;
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) {
        reject(new Error('请选择图片文件'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('图片解析失败'));
        img.onload = () => {
          try {
            const scale = Math.min(1, 280 / (img.naturalWidth || img.width || 280));
            const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
            const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('浏览器不支持图片压缩');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.7));
          } catch (e) {
            reject(e);
          }
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function submitCollectionForm(event) {
    event.preventDefault();
    if (state.imageBusy) {
      toast('图片还在压缩，请稍等一下');
      return;
    }
    const nameInput = $('collection-name');
    const name = String(nameInput && nameInput.value || '').trim().slice(0, 60);
    if (!name) {
      toast('请填写物品名称', true);
      if (nameInput) nameInput.focus();
      return;
    }
    const category = CAT_MAP[$('collection-category') && $('collection-category').value] ? $('collection-category').value : 'other';
    const member = MEMBER_MAP[$('collection-member') && $('collection-member').value] ? $('collection-member').value : 'group';
    const status = STATUS_MAP[$('collection-status') && $('collection-status').value] ? $('collection-status').value : 'owned';
    const formQty = int($('collection-qty') && $('collection-qty').value, 1, 9999, 1);
    const buyPrice = Math.max(0, num($('collection-buy-price') && $('collection-buy-price').value, 0));
    const sellPrice = Math.max(0, num($('collection-sell-price') && $('collection-sell-price').value, 0));
    const note = String($('collection-note') && $('collection-note').value || '').trim().slice(0, 240);
    const now = Date.now();
    const wasEditing = Boolean(state.editingId);
    if (wasEditing) {
      const item = state.data.items.find(entry => entry.id === state.editingId);
      if (!item) return;
      item.name = name;
      item.category = category;
      item.member = member;
      item.status = status;
      item.buyPrice = buyPrice;
      item.sellPrice = sellPrice;
      item.note = note;
      item.image = state.pendingImage;
      if (status === 'sold') {
        item.soldQty = formQty;
        item.qty = 0;
        item.acquiredQty = Math.max(item.acquiredQty || 0, formQty);
      } else if (status === 'wanted') {
        item.qty = formQty;
        item.soldQty = 0;
        item.acquiredQty = 0;
      } else {
        item.qty = formQty;
        item.acquiredQty = Math.max(item.acquiredQty || 0, formQty + (item.soldQty || 0));
      }
      item.updatedAt = now;
    } else {
      state.data.items.push({
        id: uid(),
        name,
        category,
        member,
        status,
        qty: status === 'sold' ? 0 : formQty,
        acquiredQty: status === 'wanted' ? 0 : formQty,
        soldQty: status === 'sold' ? formQty : 0,
        buyPrice,
        sellPrice,
        note,
        image: state.pendingImage,
        createdAt: now,
        updatedAt: now
      });
    }
    saveData();
    closeCollectionEditor();
    renderAll();
    toast(wasEditing ? '条目已更新' : '已加入盘点箱');
  }

  function deleteCollectionItem() {
    if (!state.editingId) return;
    const item = state.data.items.find(entry => entry.id === state.editingId);
    if (!item) return;
    if (!window.confirm(`确认删除「${item.name}」？此操作不可撤销。`)) return;
    state.data.items = state.data.items.filter(entry => entry.id !== state.editingId);
    saveData();
    closeCollectionEditor();
    renderAll();
    toast('条目已删除');
  }

  function adjustStock(id, mode) {
    const item = state.data.items.find(entry => entry.id === id);
    if (!item || item.status === 'sold' || item.status === 'wanted' || item.qty <= 0) return;
    if (mode === 'sold') {
      item.soldQty = (item.soldQty || 0) + item.qty;
      item.qty = 0;
      item.status = 'sold';
      item.updatedAt = Date.now();
      saveData();
      renderAll();
      toast(item.sellPrice > 0 ? `已标为售出，回血 ${yuan(item.sellPrice * item.soldQty)}` : '已标为售出');
      return;
    }
    item.qty -= 1;
    if (item.qty <= 0) {
      item.qty = 0;
      item.soldQty = Math.max(1, item.soldQty || 0);
      item.status = 'sold';
    }
    item.updatedAt = Date.now();
    saveData();
    renderAll();
    toast(item.status === 'sold' ? '库存已归零，自动转为已售出' : '库存 -1');
  }

  function handleGridClick(event) {
    const target = event.target && event.target.closest ? event.target.closest('[data-collection-action]') : null;
    if (!target) return;
    const action = target.dataset.collectionAction;
    const id = target.dataset.id;
    if (action === 'add') return openCollectionEditor();
    if (action === 'edit') return openCollectionEditor(id);
    if (action === 'minus' || action === 'sold') return adjustStock(id, action);
    if (action === 'reset-filters') {
      state.filters = { status: 'all', category: 'all', member: 'all' };
      syncFilterControls();
      renderGrid();
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `ONERLAND卡册备份_${todayKey()}.json`);
    toast('备份 JSON 已导出');
  }

  function readTextFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('文件读取失败'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsText(file);
    });
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const text = await readTextFile(file);
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.items)) throw new Error('不是有效的卡册备份文件');
      const items = parsed.items.map(normalizeItem).filter(Boolean);
      if (!window.confirm(`导入将覆盖当前盘点箱，共 ${items.length} 条记录。确认继续？`)) return;
      state.data.items = items;
      state.data.meta = {
        exportTitle: String(parsed.meta && parsed.meta.exportTitle || '').slice(0, 80),
        exportContact: String(parsed.meta && parsed.meta.exportContact || '').slice(0, 80)
      };
      saveData();
      syncExportFields();
      renderAll();
      toast('备份已恢复');
    } catch (e) {
      toast(e.message || '导入失败，请检查 JSON 文件', true);
    }
  }

  function loadImage(src) {
    return new Promise(resolve => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function roundRectPath(ctx, x, y, w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const chars = Array.from(String(text || ''));
    const lines = [];
    let index = 0;
    while (index < chars.length && lines.length < maxLines) {
      let line = '';
      while (index < chars.length) {
        const next = line + chars[index];
        if (line && ctx.measureText(next).width > maxWidth) break;
        line = next;
        index += 1;
      }
      lines.push(line);
    }
    if (index < chars.length && lines.length) {
      let last = lines[lines.length - 1];
      while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[lines.length - 1] = `${last}…`;
    }
    return lines;
  }

  function drawImageCover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale;
    const sh = h / scale;
    const sx = (iw - sw) / 2;
    const sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function drawBadge(ctx, text, x, y, maxWidth, style) {
    ctx.save();
    ctx.font = `700 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    const width = Math.min(maxWidth, ctx.measureText(text).width + 18);
    roundRectPath(ctx, x, y, width, 28, 14);
    ctx.fillStyle = style.fill || 'rgba(255,255,255,0.92)';
    ctx.fill();
    ctx.strokeStyle = style.stroke || 'rgba(203,213,225,0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = style.color || '#475569';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 9, y + 14, width - 18);
    ctx.restore();
    return width;
  }

  function drawSaleStamp(ctx, x, y, w, h) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(-0.18);
    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = '#be123c';
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, -76, -42, 152, 84, 10);
    ctx.stroke();
    roundRectPath(ctx, -69, -35, 138, 70, 7);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#be123c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 28px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText('已出', 0, -7);
    ctx.font = `800 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText('SOLD', 0, 22);
    ctx.restore();
  }

  function drawExportCard(ctx, item, image, x, y, w, h) {
    const category = CAT_MAP[item.category] || CAT_MAP.other;
    const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
    const status = STATUS_MAP[item.status] || STATUS_MAP.owned;
    const color = memberColor(item);
    const mediaH = 292;
    const qty = itemQty(item);
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.12)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.clip();
    if (image) {
      drawImageCover(ctx, image, x, y, w, mediaH);
    } else {
      const grad = ctx.createLinearGradient(x, y, x + w, y + mediaH);
      grad.addColorStop(0, '#f8fafc');
      grad.addColorStop(1, '#e5ebf3');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, mediaH);
      ctx.font = `70px "PingFang SC","Microsoft YaHei",sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(category.icon, x + w / 2, y + mediaH / 2);
    }
    ctx.restore();

    const firstW = drawBadge(ctx, category.short, x + 14, y + 14, w * 0.45, { color: '#475569' });
    drawBadge(ctx, member.label, x + 20 + firstW, y + 14, w - firstW - 34, {
      color,
      fill: 'rgba(255,255,255,0.94)',
      stroke: `${color}55`
    });

    const price = cardPrice(item);
    if (price) {
      ctx.save();
      ctx.font = `800 13px "PingFang SC","Microsoft YaHei",sans-serif`;
      const pw = Math.min(w - 28, ctx.measureText(price).width + 18);
      roundRectPath(ctx, x + w - 14 - pw, y + 14, pw, 28, 14);
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(price, x + w - 14 - pw / 2, y + 28);
      ctx.restore();
    }

    if (item.status === 'sold') drawSaleStamp(ctx, x, y, w, mediaH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 19px "PingFang SC","Microsoft YaHei",sans-serif`;
    const nameLines = wrapLines(ctx, item.name, w - 28, 2);
    nameLines.forEach((line, index) => ctx.fillText(line, x + 14, y + mediaH + 16 + index * 25));

    ctx.fillStyle = '#64748b';
    ctx.font = `700 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText(`${status.short} · ×${qty}`, x + 14, y + mediaH + 72);

    if (item.note) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = `500 11px "PingFang SC","Microsoft YaHei",sans-serif`;
      const noteLine = wrapLines(ctx, item.note, w - 28, 1)[0] || '';
      ctx.fillText(noteLine, x + 14, y + mediaH + 96);
    }
  }

  async function renderCollectionCanvas() {
    const items = filteredItems();
    if (!items.length) {
      toast('当前筛选下没有可导出的条目', true);
      return null;
    }
    const titleInput = $('collection-export-title');
    const contactInput = $('collection-export-contact');
    state.data.meta.exportTitle = String(titleInput && titleInput.value || '').trim().slice(0, 80);
    state.data.meta.exportContact = String(contactInput && contactInput.value || '').trim().slice(0, 80);
    saveData(false);

    const images = await Promise.all(items.map(item => loadImage(item.image)));
    const pad = 60;
    const gap = 30;
    const cardW = 360;
    const cardH = 460;
    const rowGap = 26;
    const headerH = 310;
    const footerH = 92;
    const cols = 3;
    const rows = Math.max(1, Math.ceil(items.length / cols));
    const logicalW = pad * 2 + cardW * cols + gap * (cols - 1);
    const logicalH = headerH + rows * cardH + (rows - 1) * rowGap + footerH;
    const scale = Math.min(1, 30000 / logicalH);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(logicalW * scale);
    canvas.height = Math.round(logicalH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器不支持 Canvas 导出');
    ctx.scale(scale, scale);

    const bg = ctx.createLinearGradient(0, 0, logicalW, logicalH);
    bg.addColorStop(0, '#f7f9fc');
    bg.addColorStop(0.55, '#eef2f7');
    bg.addColorStop(1, '#e3e9f2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, logicalW, logicalH);
    ctx.save();
    ctx.globalAlpha = 0.6;
    const glow = ctx.createRadialGradient(logicalW * 0.18, 20, 0, logicalW * 0.18, 20, 520);
    glow.addColorStop(0, 'rgba(221,5,20,0.10)');
    glow.addColorStop(1, 'rgba(221,5,20,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, logicalW, 600);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#be123c';
    ctx.font = `800 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText('ONERLAND · COLLECTION ARCHIVE', pad, 42);
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 40px "PingFang SC","Microsoft YaHei",sans-serif`;
    const title = state.data.meta.exportTitle || '卡册与周边 · 盘点清单';
    const titleLines = wrapLines(ctx, title, logicalW - pad * 2, 2);
    titleLines.forEach((line, index) => ctx.fillText(line, pad, 68 + index * 48));
    const titleBottom = 68 + titleLines.length * 48;

    ctx.fillStyle = '#64748b';
    ctx.font = `600 15px "PingFang SC","Microsoft YaHei",sans-serif`;
    const stats = totals();
    ctx.fillText(`${todayKey()} · 当前筛选 ${items.length} 件 · 已拥有 ${stats.owned} / 求收 ${stats.wanted} / 待出 ${stats.selling} · 净投入 ${yuan(stats.net)}`, pad, titleBottom + 8);

    const contact = state.data.meta.exportContact || '联系暗号：超话 / 闲鱼同名';
    ctx.fillStyle = '#334155';
    ctx.font = `700 16px "PingFang SC","Microsoft YaHei",sans-serif`;
    const contactW = Math.min(logicalW - pad * 2, ctx.measureText(contact).width + 30);
    roundRectPath(ctx, pad, titleBottom + 40, contactW, 36, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(203,213,225,0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.textBaseline = 'middle';
    ctx.fillText(contact, pad + 15, titleBottom + 58, contactW - 30);

    items.forEach((item, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = pad + col * (cardW + gap);
      const y = headerH + row * (cardH + rowGap);
      drawExportCard(ctx, item, images[index], x, y, cardW, cardH);
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText('数据仅保存在本地浏览器 · ONERLAND 卡册与周边', logicalW / 2, logicalH - footerH / 2);
    return canvas.toDataURL('image/png');
  }

  async function generateCollectionCanvas() {
    const button = $('collection-generate-btn');
    if (button) {
      if (button.disabled) return;
      button.disabled = true;
      button.textContent = '⏳ 生成中…';
    }
    try {
      const url = await renderCollectionCanvas();
      if (!url) return;
      state.lastCanvasDataUrl = url;
      previewImg.src = url;
      previewModal.classList.remove('hidden');
      previewModal.setAttribute('aria-hidden', 'false');
      toast('盘点长图已生成');
    } catch (e) {
      toast(e.message || '长图生成失败', true);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = '🖼️ 生成九宫格盘点图';
      }
    }
  }

  function closeCollectionPreview() {
    previewModal.classList.add('hidden');
    previewModal.setAttribute('aria-hidden', 'true');
  }

  function downloadCollectionCanvas() {
    if (!state.lastCanvasDataUrl) return;
    const link = document.createElement('a');
    link.href = state.lastCanvasDataUrl;
    link.download = `ONERLAND盘点_${todayKey()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast('盘点长图已开始下载');
  }

  function syncMetaFromInputs() {
    const title = $('collection-export-title');
    const contact = $('collection-export-contact');
    state.data.meta.exportTitle = String(title && title.value || '').trim().slice(0, 80);
    state.data.meta.exportContact = String(contact && contact.value || '').trim().slice(0, 80);
  }

  function collectionTextList() {
    syncMetaFromInputs();
    const items = filteredItems();
    if (!items.length) {
      toast('当前筛选下没有可复制的条目', true);
      return '';
    }
    const stats = totals();
    const lines = [
      `🎒 ONERLAND 卡册与周边盘点 · ${todayKey()}`,
      state.data.meta.exportTitle ? `出物说明：${state.data.meta.exportTitle}` : '',
      state.data.meta.exportContact ? `联系暗号：${state.data.meta.exportContact}` : '',
      `统计：已拥有 ${stats.owned} 件 / 求收 ${stats.wanted} 件 / 待出 ${stats.selling} 件 / 净投入 ${yuan(stats.net)}`,
      ''
    ].filter(Boolean);
    items.forEach((item, index) => {
      const category = CAT_MAP[item.category] || CAT_MAP.other;
      const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
      const status = STATUS_MAP[item.status] || STATUS_MAP.owned;
      const qty = itemQty(item);
      const priceParts = [];
      if (item.buyPrice > 0) priceParts.push(`买入 ¥${money(item.buyPrice)}`);
      if (item.sellPrice > 0) priceParts.push(`${item.status === 'sold' ? '售出' : '出价'} ¥${money(item.sellPrice)}`);
      lines.push(`${index + 1}. ${item.name} | ${category.short} | ${member.label} | ${status.short} ×${qty}${priceParts.length ? ` | ${priceParts.join(' / ')}` : ''}${item.note ? ` | ${item.note}` : ''}`);
    });
    return lines.join('\n');
  }

  async function copyCollectionText() {
    const text = collectionTextList();
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      toast('文字清单已复制');
    } catch (e) {
      toast('复制失败，请手动选择文本', true);
    }
  }

  function bind() {
    const status = $('collection-filter-status');
    const category = $('collection-filter-category');
    const member = $('collection-filter-member');
    if (status) status.addEventListener('change', () => { state.filters.status = status.value || 'all'; renderGrid(); });
    if (category) category.addEventListener('change', () => { state.filters.category = category.value || 'all'; renderGrid(); });
    if (member) member.addEventListener('change', () => { state.filters.member = member.value || 'all'; renderGrid(); });
    grid.addEventListener('click', handleGridClick);

    const fileInput = $('collection-image-input');
    if (fileInput) {
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const token = state.imageToken + 1;
        state.imageToken = token;
        state.imageBusy = true;
        const statusNote = $('collection-image-status');
        if (statusNote) statusNote.textContent = '图片压缩中…';
        try {
          const dataUrl = await compressImage(file);
          if (token !== state.imageToken) return;
          state.pendingImage = dataUrl;
          updateImagePreview();
          if (statusNote) statusNote.textContent = `已压缩保存 · ${Math.round(dataUrl.length / 1024)}KB`;
        } catch (e) {
          if (statusNote) statusNote.textContent = '自动压缩至宽 280px · JPEG 0.7';
          toast(e.message || '图片处理失败', true);
        } finally {
          if (token === state.imageToken) state.imageBusy = false;
          fileInput.value = '';
        }
      });
    }
    const clearImage = $('collection-image-clear');
    if (clearImage) clearImage.addEventListener('click', () => {
      state.pendingImage = '';
      state.imageToken += 1;
      state.imageBusy = false;
      updateImagePreview();
      const statusNote = $('collection-image-status');
      if (statusNote) statusNote.textContent = '自动压缩至宽 280px · JPEG 0.7';
    });

    const exportBtn = $('collection-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);
    const importBtn = $('collection-import-btn');
    const importInput = $('collection-import-input');
    if (importBtn && importInput) {
      importBtn.addEventListener('click', () => importInput.click());
      importInput.addEventListener('change', () => {
        const file = importInput.files && importInput.files[0];
        importInput.value = '';
        if (file) importBackup(file);
      });
    }
    const generateBtn = $('collection-generate-btn');
    if (generateBtn) generateBtn.addEventListener('click', generateCollectionCanvas);
    const copyBtn = $('collection-copy-btn');
    if (copyBtn) copyBtn.addEventListener('click', copyCollectionText);

    const exportTitle = $('collection-export-title');
    const exportContact = $('collection-export-contact');
    const saveMeta = () => {
      state.data.meta.exportTitle = String(exportTitle && exportTitle.value || '').slice(0, 80);
      state.data.meta.exportContact = String(exportContact && exportContact.value || '').slice(0, 80);
      saveData(false);
    };
    if (exportTitle) exportTitle.addEventListener('change', saveMeta);
    if (exportContact) exportContact.addEventListener('change', saveMeta);
  }

  loadData();
  bind();
  window.openCollectionModal = openCollectionModal;
  window.closeCollectionModal = closeCollectionModal;
  window.openCollectionEditor = openCollectionEditor;
  window.closeCollectionEditor = closeCollectionEditor;
  window.submitCollectionForm = submitCollectionForm;
  window.deleteCollectionItem = deleteCollectionItem;
  window.downloadCollectionCanvas = downloadCollectionCanvas;
  window.closeCollectionPreview = closeCollectionPreview;
  window.generateCollectionCanvas = generateCollectionCanvas;
  window.copyCollectionText = copyCollectionText;
})();
