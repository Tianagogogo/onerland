// compressImageToDataURL 统一由 js/store.js 提供（store.js 先于 parser.js 加载），此处不再重复声明

function preprocessImageForLocalOCR(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scale = img.width < 1200 ? 2 : 1.3;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.filter = 'grayscale(100%) contrast(165%) brightness(105%)';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

const OCR_TOUR_THEME_ALIASES = {
  '镜像导游记': '镜像环游记',
  '镜像寻游记': '镜像环游记',
  '镜像寻旅': '镜像环游记'
};

function normalizeOCRTourTheme(value) {
  let text = String(value == null ? '' : value).trim();
  Object.keys(OCR_TOUR_THEME_ALIASES).forEach(wrong => {
    text = text.split(wrong).join(OCR_TOUR_THEME_ALIASES[wrong]);
  });
  return text;
}

function inferShowCategoryFromText(text) {
  return /音乐节|嘉年华|music\s*fest(?:ival)?|festival/i.test(String(text || '')) ? 'festival' : 'tour';
}
window.inferShowCategoryFromText = inferShowCategoryFromText;

function parseShowsFromOCRText(rawText) {
  const year = new Date().getFullYear();
  const inferredCategory = inferShowCategoryFromText(rawText);
  let artist = 'ONER';
  if (rawText.includes('岳岳') || /PINKRAY/i.test(rawText)) artist = '岳岳';
  else if (rawText.includes('木子洋') || /KWIN/i.test(rawText)) artist = '木子洋';
  else if (rawText.includes('灵超') || /DIDI/i.test(rawText)) artist = '灵超';
  else if (rawText.includes('坤音')) artist = '坤音娱乐';

  const seriesMatch = rawText.match(/(chillparty\s*plus\+?|chillparty|[「《][^」》]+[」》])/i);
  const theme = normalizeOCRTourTheme(seriesMatch ? seriesMatch[1].trim() : '');

  const rows = [];
  rawText.split(/\n+/).map(l => l.trim()).filter(Boolean).forEach(line => {
    const d = line.match(/(?:(\d{4})[年\.\-\/])?(\d{1,2})[月\.\-\/](\d{1,2})[日号]?/);
    const c = line.match(/(北京|上海|广州|深圳|杭州|南京|合肥|西安|成都|重庆|武汉|长沙|苏州|天津|郑州|青岛|厦门|[\u4e00-\u9fa5]{2,4}站)/);
    if (d && c) {
      const y = d[1] || year;
      const m = d[2].padStart(2, '0');
      const day = d[3].padStart(2, '0');
      rows.push({
        artist,
        theme,
        city_or_title: c[1].endsWith('站') ? c[1] : `${c[1]}站`,
        date: `${y}-${m}-${day}`,
        venue: line.replace(c[0], '').trim().slice(0, 24),
        category: inferredCategory
      });
    }
  });

  if (rows.length >= 2) return rows;

  const singleDate = rawText.match(/(?:(\d{4})[年\.\-\/])?(\d{1,2})[月\.\-\/](\d{1,2})[日号]?/);
  const dateStr = singleDate ? `${singleDate[1] || year}-${singleDate[2].padStart(2, '0')}-${singleDate[3].padStart(2, '0')}` : '';
  return [{
    artist,
    theme,
    city_or_title: theme || '识别场次',
    date: dateStr,
    venue: '',
    category: inferredCategory
  }];
}

async function recognizePosterShows(posterUrl, onStatus) {
  const status = typeof onStatus === 'function' ? onStatus : () => {};
  const apiKey = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  const models = ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite'];
  const promptText = '识别海报或排期表中的演出场次，仅返回JSON数组：[{"artist":"","theme":"","city_or_title":"","date":"YYYY-MM-DD","venue":"","category":"tour|festival"}]；音乐节/Festival/嘉年华填 festival，其余填 tour';
  let shows = [];
  let aiSucceeded = false;
  let aiError = null;

  if (apiKey && posterUrl.startsWith('data:image/')) {
    const base64 = posterUrl.split(',')[1];
    const mime = posterUrl.split(';')[0].split(':')[1] || 'image/jpeg';

    try {
      for (const model of models) {
        status(`🤖 正在尝试模型 ${model} 识别海报...`);
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: promptText },
                { inline_data: { mime_type: mime, data: base64 } }
              ]
            }]
          })
        });
        if (resp.status === 404) continue;
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        const txt = json.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
        shows = JSON.parse(txt.replace(/```json|```/gi, '').trim());
        aiSucceeded = true;
        break;
      }
    } catch (e) {
      aiError = e;
    }
  }

  if (!aiSucceeded) {
    if (typeof Tesseract === 'undefined') {
      throw aiError || new Error('这次没识别出来，换个更清晰的图再试一次就好');
    }
    status('🔍 AI 节点不可用，已自动切换本地中文 OCR 识别...');
    const enhanced = posterUrl.startsWith('data:image/') ? await preprocessImageForLocalOCR(posterUrl) : posterUrl;
    const res = await Tesseract.recognize(enhanced, 'chi_sim+eng');
    shows = parseShowsFromOCRText((res.data?.text || '').trim());
  }

  return (Array.isArray(shows) ? shows : []).map(item => {
    const theme = normalizeOCRTourTheme(item && item.theme);
    const cityOrTitle = normalizeOCRTourTheme(item && item.city_or_title);
    return Object.assign({}, item, {
      theme,
      city_or_title: cityOrTitle,
      category: inferShowCategoryFromText(`${item && item.category || ''} ${theme} ${cityOrTitle}`)
    });
  });
}

async function runPosterOCRRecognition() {
  const posterUrl = (document.getElementById('adm-poster')?.value || '').trim();
  if (!posterUrl) return alert('请先上传或填写海报图片！');

  const statusEl = document.getElementById('adm-ocr-status');
  const btn = document.getElementById('adm-ocr-btn');
  statusEl.classList.remove('hidden');
  btn.disabled = true;
  btn.textContent = '⏳ 识别中...';

  try {
    const shows = await recognizePosterShows(posterUrl, msg => { statusEl.textContent = msg; });

    if (!shows.length) {
      statusEl.textContent = '⚠️ 未识别到明确场次，请手动填写。';
      return;
    }

    const first = shows[0];
    if (first.artist) document.getElementById('adm-artist').value = first.artist;
    document.getElementById('adm-title').value = first.theme && first.city_or_title && !first.city_or_title.includes(first.theme)
      ? `${first.theme} · ${first.city_or_title}`
      : (first.city_or_title || first.theme || '');
    if (first.date) document.getElementById('adm-date').value = first.date.slice(0, 10);
    if (first.venue) document.getElementById('adm-body').value = first.venue;
    if (typeof setAdminShowCategory === 'function') setAdminShowCategory(first.category || 'tour');

    renderOCRBatchList(shows, { posterUrl, sourceName: '当前海报' });
    statusEl.textContent = `✅ 识别完成（共 ${shows.length} 场），请核对后保存。`;
  } catch (e) {
    statusEl.textContent = `❌ 识图失败：${e.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = '🔍 识别海报场次';
  }
}


let ocrBatchDrafts = [];

function ocrBatchEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function isOCRPlaceholderDraft(item) {
  const title = String(item && item.title || '').trim();
  const venue = String(item && item.venue || '').trim();
  return !title || title === '识别场次' || /^场次\s*#\d+$/.test(title)
    || !venue || venue === '场馆待补充';
}

function removeOCRBatchDraftsByMatch(match) {
  const m = match && typeof match === 'object' ? match : {};
  const norm = value => String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[\s·・\-—_|（）()\[\]【】]/g, '');
  const targetTitle = norm(m.title || m.city || '');
  const targetDate = String(m.date || m.show_date || m.showDate || '').slice(0, 10);
  if (!targetTitle && !targetDate) return 0;
  const before = ocrBatchDrafts.length;
  ocrBatchDrafts = ocrBatchDrafts.filter(item => {
    if (!item) return false;
    const itemDate = String(item.date || '').slice(0, 10);
    const itemTitle = norm(item.title || item.city || '');
    const titleHit = targetTitle && itemTitle && (itemTitle === targetTitle || itemTitle.includes(targetTitle) || targetTitle.includes(itemTitle));
    if (targetTitle && titleHit && (!targetDate || itemDate === targetDate)) return false;
    if (targetDate && itemDate === targetDate && !targetTitle) return false;
    return true;
  });
  const removed = before - ocrBatchDrafts.length;
  if (removed) {
    if (typeof renderOCRBatchRows === 'function') renderOCRBatchRows(true);
    if (typeof updateOCRBatchSaveButton === 'function') updateOCRBatchSaveButton();
  }
  return removed;
}
window.removeOCRBatchDraftsByMatch = removeOCRBatchDraftsByMatch;
function makeOCRBatchDrafts(shows, posterUrl, sourceName) {
  return (Array.isArray(shows) ? shows : []).map((s, idx) => {
    const theme = normalizeOCRTourTheme((s && s.theme) || '');
    const rawCity = normalizeOCRTourTheme((s && (s.city || s.city_or_title)) || '');
    const title = theme && rawCity && !rawCity.includes(theme)
      ? `${theme} · ${rawCity}`
      : (rawCity || theme || `场次 #${idx + 1}`);
    const venue = String((s && s.venue) || '').trim() || '场馆待补充';
    const placeholder = title === '识别场次' || !theme && !rawCity || venue === '场馆待补充';
    const category = s && s.category === 'festival'
      ? 'festival'
      : (s && s.category === 'tour' ? 'tour' : inferShowCategoryFromText(`${theme} ${title}`));
    return {
      checked: !placeholder,
      fatal: false,
      incomplete: placeholder,
      error: placeholder ? '' : '',
      artist: String((s && s.artist) || 'ONER').trim() || 'ONER',
      title,
      city: rawCity || '待定城市',
      date: String((s && s.date) || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
      venue,
      category,
      posterUrl: String(posterUrl || ''),
      sourceName: String(sourceName || '海报')
    };
  });
}

function countOCRBatchDrafts() {
  return ocrBatchDrafts.filter(item => item.checked && !item.fatal && String(item.title || '').trim()).length;
}

function updateOCRBatchSaveButton() {
  const btn = document.getElementById('adm-ocr-batch-save');
  const count = countOCRBatchDrafts();
  if (btn) {
    btn.textContent = `✅ 批量保存全部演出（${count} 场）`;
    btn.disabled = count === 0;
  }
}

function renderOCRBatchRows(force) {
  const box = document.getElementById('adm-ocr-batch-box');
  const listEl = document.getElementById('adm-ocr-batch-list');
  if (!box || !listEl) return;
  if (!ocrBatchDrafts.length || (!force && ocrBatchDrafts.length < 2)) {
    box.classList.add('hidden');
    updateOCRBatchSaveButton();
    return;
  }

  listEl.innerHTML = ocrBatchDrafts.map((item, i) => {
    if (item.fatal) {
      return `
        <div class="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] space-y-1">
          <div class="flex items-center gap-2">
            ${item.posterUrl ? `<div class="w-16 shrink-0"><img src="${ocrBatchEsc(item.posterUrl)}" alt="${ocrBatchEsc(item.sourceName)}" title="点击放大查看高清海报" onclick="openPosterLightbox(this.src, this.alt)" class="w-10 h-12 rounded object-cover border border-rose-200 bg-white cursor-zoom-in" /><div class="ocr-thumb-file" title="${ocrBatchEsc(item.sourceName)}">${ocrBatchEsc(item.sourceName)}</div></div>` : ''}
            <div class="min-w-0">
              <div class="font-bold text-rose-700 truncate">${ocrBatchEsc(item.sourceName)}</div>
              <div class="text-rose-600 leading-relaxed">${ocrBatchEsc(item.error || '识别失败')}</div>
            </div>
          </div>
        </div>`;
    }
    return `
      <div class="p-2 rounded-lg bg-white border border-slate-200 space-y-1.5">
        <div class="flex items-start gap-2">
          <input type="checkbox" ${item.checked ? 'checked' : ''} onchange="ocrBatchDrafts[${i}].checked = this.checked; updateOCRBatchSaveButton()" class="mt-1 shrink-0" />
          <div class="w-16 shrink-0">
            <img src="${ocrBatchEsc(item.posterUrl)}" alt="${ocrBatchEsc(item.sourceName || '海报缩略图')}" title="点击放大查看高清海报" onclick="openPosterLightbox(this.src, this.alt)" class="w-10 h-12 rounded object-cover border border-slate-200 bg-slate-50 cursor-zoom-in" />
            <div class="ocr-thumb-file" title="${ocrBatchEsc(item.sourceName || '')}">${ocrBatchEsc(item.sourceName || '')}</div>
          </div>
          <div class="flex-1 min-w-0 space-y-1.5">
            <input type="text" value="${ocrBatchEsc(item.title)}" placeholder="演出名称" oninput="ocrBatchDrafts[${i}].title = this.value; updateOCRBatchSaveButton()" class="w-full px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold" />
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input type="date" value="${ocrBatchEsc(item.date)}" oninput="ocrBatchDrafts[${i}].date = this.value" class="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[10.5px] text-slate-600" />
              <input type="text" value="${ocrBatchEsc(item.city)}" placeholder="城市" oninput="ocrBatchDrafts[${i}].city = this.value" class="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[10.5px] text-slate-600" />
              <input type="text" value="${ocrBatchEsc(item.venue)}" placeholder="场馆" oninput="ocrBatchDrafts[${i}].venue = this.value" class="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[10.5px] text-slate-600" />
              <select onchange="ocrBatchDrafts[${i}].artist = this.value" class="select-clean w-full text-[10.5px]">
                ${['ONER', '岳岳', '木子洋', '灵超', '坤音娱乐'].map(a => `<option value="${a}" ${item.artist === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
              <select onchange="ocrBatchDrafts[${i}].category = this.value" class="select-clean w-full text-[10.5px]">
                <option value="tour" ${item.category !== 'festival' ? 'selected' : ''}>🎤 巡演</option>
                <option value="festival" ${item.category === 'festival' ? 'selected' : ''}>🎪 音乐节</option>
              </select>
            </div>
            <div class="text-[9.5px] ${item.incomplete ? 'text-slate-400' : (item.error ? 'text-rose-600' : 'text-slate-400')} truncate">
              ${item.incomplete ? 'ℹ️ 未识别到完整信息，手动补全后勾选即可一并保存' : (item.error ? `⚠️ ${ocrBatchEsc(item.error)}` : `来源：${ocrBatchEsc(item.sourceName)}`)}
            </div>
          </div>
        </div>
      </div>`;
  }).join('');
  box.classList.remove('hidden');
  updateOCRBatchSaveButton();
}

function renderOCRBatchList(shows, options) {
  const opts = options || {};
  const posterUrl = String(opts.posterUrl || document.getElementById('adm-poster')?.value || '').trim();
  ocrBatchDrafts = makeOCRBatchDrafts(shows, posterUrl, opts.sourceName || '当前海报');
  renderOCRBatchRows(Boolean(opts.force));
}

function buildOCRBatchPayload(item, type, posterUrlOverride) {
  const date = String(item.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const city = normalizeOCRTourTheme(item.city) || '待定场次';
  const venue = String(item.venue || '').trim() || '场馆待补充';
  const posterUrl = String(posterUrlOverride || item.posterUrl || '');
  const seriesName = normalizeSeriesKey(normalizeOCRTourTheme(item.title));
  const category = item.category === 'festival' ? 'festival' : 'tour';
  if (type === 'archive') {
    return {
      title: `ARCHIVE|${item.artist}|${item.title}|${date}`,
      ticket_time: `${date}T19:30`,
      platform: `ARCHIVE:${JSON.stringify({ subType: category, category, venue, posterUrl, theme: seriesName })}`,
      poster_url: posterUrl,
      series_name: seriesName,
      show_date: date,
      city,
      venue,
      url: ''
    };
  }
  return {
    title: `${item.artist}|${city}|${venue}|${date}|`,
    ticket_time: `${date}T19:30`,
    platform: `META:${JSON.stringify({ rounds: [], subType: category, category, posterUrl, theme: seriesName, slot: '', time_slot: '' })}`,
    poster_url: posterUrl,
    series_name: seriesName,
    show_date: date,
    city,
    venue,
    url: ''
  };
}

function ensureTourBatchPasscode() {
  let key = typeof getStoredAdminPasscode === 'function' ? String(getStoredAdminPasscode() || '').trim() : '';
  if (key) return key;
  let typed = '';
  try { typed = window.prompt('请输入管理员口令以保存批量演出：') || ''; } catch (e) { typed = ''; }
  typed = String(typed).trim();
  if (!typed) throw new Error('未填写管理员口令，已取消批量保存');
  if (typeof setStoredAdminPasscode === 'function') setStoredAdminPasscode(typed);
  return typed;
}

function isTourBatchAuthError(err) {
  const message = String(err && err.message || '');
  return Boolean(err && (err.status === 401 || err.status === 403 || String(err.code || '') === '28000'))
    || /Unauthorized|invalid admin|管理员口令|Admin key/i.test(message);
}

function singleTicketPayloadFromBatch(payload) {
  const src = payload && typeof payload === 'object' ? payload : {};
  const out = {
    title: src.title,
    ticket_time: src.ticket_time || null,
    platform: src.platform,
    url: src.url || null,
    status: src.status || 'scheduled'
  };
  Object.keys(out).forEach(key => { if (out[key] == null) delete out[key]; });
  return out;
}

async function createTourViaExistingSingle(payload, passcode) {
  const singlePayload = singleTicketPayloadFromBatch(payload);
  let lastError = null;

  // 优先复用单条新增演出的 /api/admin 写入链路（service_role + 管理员校验）
  if (typeof adminApi === 'function') {
    try {
      const data = await adminApi('createTicket', singlePayload);
      const row = Array.isArray(data) ? data[0] : data;
      if (row && row.id != null) return { count: 1, rows: [row], fallback: 'adminApi' };
      throw new Error('单条新增接口未返回有效演出 ID');
    } catch (err) {
      lastError = err;
    }
  }

  // 兼容已部署 admin_create_show 单条 RPC 的环境
  try {
    const data = await securityRpc('admin_create_show', {
      p_admin_key: passcode,
      p_row: singlePayload
    });
    const row = data && (Array.isArray(data.rows) ? data.rows[0] : (Array.isArray(data) ? data[0] : data));
    if (row && row.id != null) {
      return { count: Number(data && data.count != null ? data.count : 1), rows: [row], fallback: 'admin_create_show' };
    }
    lastError = new Error('admin_create_show 未返回有效演出 ID');
  } catch (err) {
    lastError = err;
  }

  throw new Error(`批量保存函数不存在，单条保存兜底也失败：${lastError && lastError.message ? lastError.message : '未知错误'}`);
}

async function batchCreateTourViaRpc(payload, passcode, allowRetry = true) {
  // 与底部单条新增表单完全同源：优先走 /api/admin 的 createTicket，避免依赖 _tours_admin_ok
  try {
    return await createTourViaExistingSingle(payload, passcode);
  } catch (err) {
    if (!allowRetry || !isTourBatchAuthError(err)) throw err;
    if (typeof clearStoredAdminPasscode === 'function') clearStoredAdminPasscode();
    let typed = '';
    try { typed = window.prompt('管理员口令已失效，请重新输入：') || ''; } catch (e) { typed = ''; }
    typed = String(typed).trim();
    if (!typed) throw new Error('管理员口令已失效，且未重新输入，批量保存已取消');
    if (typeof setStoredAdminPasscode === 'function') setStoredAdminPasscode(typed);
    return batchCreateTourViaRpc(payload, typed, false);
  }
}

async function importOCRBatchShows() {
  const chosen = ocrBatchDrafts.filter(x => x.checked && !x.fatal);
  if (!chosen.length) return alert('请先勾选要保存的演出');
  const missing = chosen.find(item => !String(item.title || '').trim());
  if (missing) return alert(`「${missing.sourceName}」的演出名称不能为空`);
  const placeholder = chosen.find(item => isOCRPlaceholderDraft(item));
  if (placeholder) return alert(`「${placeholder.sourceName}」仍是识别占位「识别场次 / 场馆待补充」，请先在预览列表补全演出名称和场馆`);

  const type = document.getElementById('adm-type').value === 'archive' ? 'archive' : 'ticket';
  const btn = document.getElementById('adm-ocr-batch-save');
  const statusEl = document.getElementById('adm-ocr-status');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在保存...'; }

  let okCount = 0;
  const failed = [];
  try {
    // 与单条保存统一：优先使用当前会话管理员口令；为空必须人工输入，绝不匿名写表
    let passcode = ensureTourBatchPasscode();
    for (const item of chosen) {
      try {
        if (statusEl) {
          statusEl.classList.remove('hidden');
          statusEl.textContent = `正在上传并保存第 ${okCount + failed.length + 1} / ${chosen.length} 场…`;
        }
        // 图片先独立上传，RPC 只传公网 URL，避免 Base64 请求体过大超时
        const posterUrl = typeof uploadTourPosterToCloud === 'function'
          ? await uploadTourPosterToCloud(item.posterUrl, `shows/${String(item.date || '').slice(0, 10)}`)
          : String(item.posterUrl || '');
        const result = await batchCreateTourViaRpc(buildOCRBatchPayload(item, type, posterUrl), passcode);
        passcode = typeof getStoredAdminPasscode === 'function'
          ? (String(getStoredAdminPasscode() || '').trim() || passcode)
          : passcode;
        const resultRow = result && (Array.isArray(result.rows) ? result.rows[0] : (Array.isArray(result) ? result[0] : null));
        const savedCount = Number(result && result.count != null ? result.count : (resultRow ? 1 : 0));
        if (!resultRow || !Number.isFinite(savedCount) || savedCount < 1) {
          throw new Error('数据库未返回有效写入结果');
        }
        item._cloudId = resultRow.id;
        item._saved = true;
        okCount += 1;
      } catch (e) {
        item.error = `云端写入失败：${e.message || '网络异常'}`;
        item._saved = false;
        failed.push(`${item.sourceName}「${item.title}」：${e.message || '网络异常'}`);
      }
    }

    ocrBatchDrafts = ocrBatchDrafts.filter(item => !item._saved);
    renderOCRBatchRows(true);
    if (okCount && typeof loadTourData === 'function') {
      // 必须等云端最新列表回填完成，清掉前端临时 ID / 旧缓存后再允许编辑
      try {
        await loadTourData(true);
      } catch (err) {
        console.warn('批量导入后刷新数据失败:', err);
      }
    }

    if (failed.length || ocrBatchDrafts.some(item => item.fatal)) {
      const fatalCount = ocrBatchDrafts.filter(item => item.fatal).length;
      if (statusEl) {
        statusEl.classList.remove('hidden');
        statusEl.textContent = fatalCount
          ? `⚠️ 已保存 ${okCount} 场，${fatalCount} 张海报识别失败，异常条目已保留。`
          : `⚠️ 已保存 ${okCount} 场，${failed.length} 场失败，可修改后重试。`;
      }
      const firstError = failed.length ? failed[0] : '存在识别失败条目，请检查后重试';
      if (typeof toastError === 'function') toastError(`批量保存失败：${firstError}`, 8000);
      else alert(`批量保存失败：${firstError}`);
      return;
    }

    document.getElementById('adm-ocr-batch-box').classList.add('hidden');
    if (typeof resetAdminForm === 'function') resetAdminForm();
    if (typeof closeModalWithToast === 'function') closeModalWithToast('hidden-admin-modal', `✅ 已批量保存 ${okCount} 场演出`);
    else showToast(`已成功导入 ${okCount} 场演出`);
  } catch (e) {
    if (statusEl) {
      statusEl.classList.remove('hidden');
      statusEl.textContent = `❌ 批量保存失败：${e.message || '网络异常'}`;
    }
    if (typeof toastError === 'function') toastError(`批量保存失败：${e.message || '网络异常'}`, 8000);
    else alert(`批量保存失败：${e.message || '网络异常'}`);
  } finally {
    if (typeof updateOCRBatchSaveButton === 'function') updateOCRBatchSaveButton();
    if (btn) {
      btn.disabled = ocrBatchDrafts.filter(item => item.checked && !item.fatal).length === 0;
      btn.textContent = `✅ 批量保存全部演出（${countOCRBatchDrafts()} 场）`;
    }
  }
}

// ================= 音乐节时间表 OCR：识别 ONER / 成员上台时段 =================
function normalizeOCRSlotText(text) {
  return String(text || '')
    .replace(/[：]/g, ':')
    .replace(/[．]/g, '.')
    .replace(/[ \t\u00a0]+/g, ' ');
}

function normalizeSlotClock(matchA, matchB) {
  const pad = v => {
    const [h, m] = String(v).split(/[:.]/);
    return `${String(h).padStart(2, '0')}:${String(m || '00').padStart(2, '0')}`;
  };
  if (matchB) return `${pad(matchA)}-${pad(matchB)}`;
  return pad(matchA);
}

// 从 OCR 全文中找「关键词所在行（或邻近行）」的时间段
// 兼容双行堆叠时间表：开始时间在上、结束时间在下、中间无横杠（如 18:00 / 18:40 上下两行）
function parseArtistTimeSlotFromOCRText(rawText) {
  const text = normalizeOCRSlotText(rawText);
  if (!text) return '';
  const keywords = ['ONER', '岳岳', '木子洋', '灵超', 'PINKRAY', 'KWIN', 'DIDI'];
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const rangeRe = /(\d{1,2}[:.]\d{2})\s*(?:-|~|—|–|至|to)\s*(\d{1,2}[:.]\d{2})/i;
  const singleRe = /(\d{1,2}[:.]\d{2})/g;
  const collectClocks = raw => {
    const out = [];
    let m;
    const re = new RegExp(singleRe.source, 'g');
    while ((m = re.exec(raw)) !== null) out.push(m[1]);
    return out;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!keywords.some(k => line.toUpperCase().includes(k.toUpperCase()))) continue;
    const range = line.match(rangeRe);
    if (range) return normalizeSlotClock(range[1], range[2]);
    // 上下堆叠 / 邻近两行：把关键词行及其后 2 行拼成窗口，优先取完整区间
    const windowLines = [line, lines[i + 1] || '', lines[i + 2] || ''];
    const windowText = windowLines.join(' ');
    const nearRange = windowText.match(rangeRe);
    if (nearRange) return normalizeSlotClock(nearRange[1], nearRange[2]);
    // 无横杠：窗口内相邻两个独立时间点自动拼接为区间（18:00 + 18:40 => 18:00-18:40）
    const clocks = collectClocks(windowText);
    if (clocks.length >= 2) return normalizeSlotClock(clocks[0], clocks[1]);
    const single = line.match(singleRe);
    if (single) return normalizeSlotClock(single[0]);
  }
  // 全文兜底：先找区间，再找上下相邻的两个时间点
  const globalRange = text.match(rangeRe);
  if (globalRange) return normalizeSlotClock(globalRange[1], globalRange[2]);
  const allClocks = collectClocks(text);
  if (allClocks.length >= 2 && allClocks[0] !== allClocks[1]) {
    return normalizeSlotClock(allClocks[0], allClocks[1]);
  }
  return '';
}

function loadImageAsDataURL(src) {
  return new Promise(resolve => {
    if (!/^https?:/i.test(String(src || ''))) return resolve(src);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        canvas.getContext('2d').drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (e) {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

async function recognizeTimetableSlot(dataUrl) {
  if (!dataUrl) return '';
  if (typeof Tesseract === 'undefined') return '';
  const normalizedSrc = await loadImageAsDataURL(dataUrl);
  const enhanced = /^data:image\//i.test(normalizedSrc)
    ? await preprocessImageForLocalOCR(normalizedSrc).catch(() => normalizedSrc)
    : normalizedSrc;
  const res = await Tesseract.recognize(enhanced, 'chi_sim+eng');
  return parseArtistTimeSlotFromOCRText(res && res.data ? res.data.text : '');
}
