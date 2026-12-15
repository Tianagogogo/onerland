// compressImageToDataURL 统一由 js/store.js 提供（store.js 先于 parser.js 加载），此处不再重复声明

function preprocessImageForLocalOCR(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxEdge = Math.max(img.width, img.height) || 1;
      const scale = maxEdge < 1600 ? Math.min(2, 1600 / maxEdge) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.filter = 'grayscale(100%) contrast(125%) brightness(104%)';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

const OCR_TOUR_THEME_ALIASES = {
  '极致声色': '极尽声色',
  '镜像导游记': '镜像环游记',
  '镜像寻游记': '镜像环游记',
  '镜像寻旅': '镜像环游记',
  '镜象环游记': '镜像环游记'
};

function normalizeOCRTourTheme(value) {
  let text = String(value == null ? '' : value).trim();
  Object.keys(OCR_TOUR_THEME_ALIASES).forEach(wrong => {
    text = text.split(wrong).join(OCR_TOUR_THEME_ALIASES[wrong]);
  });
  return text;
}

function inferShowCategoryFromText(text) {
  if (typeof detectShowCategoryFromText === 'function') return detectShowCategoryFromText(text) || 'tour';
  return /音乐节|嘉年华|music\s*fest(?:ival)?|festival/i.test(String(text || '')) ? 'festival' : 'tour';
}
window.inferShowCategoryFromText = inferShowCategoryFromText;

function parseShowsFromOCRText(rawText) {
  const text = String(rawText || '');
  const yearMatch = text.match(/(20\d{2})/);
  const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const inferredCategory = inferShowCategoryFromText(text);
  let artist = 'ONER';
  if (text.includes('岳岳') || /PINKRAY/i.test(text)) artist = '岳岳';
  else if (text.includes('木子洋') || /KWIN/i.test(text)) artist = '木子洋';
  else if (text.includes('灵超') || /DIDI/i.test(text)) artist = '灵超';
  else if (text.includes('坤音')) artist = '坤音娱乐';

  const seriesMatch = text.match(/(极尽声色|极致声色|chill\s*party\s*plus\+?|chill\s*party|无限未来|恶浪狂欢季|镜像环游记|镜象环游记|夏日八周年游园会|[「《][^」》\n]{2,24}[」》]|[^\n]{2,18}(?:音乐节|音乐嘉年华|嘉年华))/i);
  const theme = normalizeOCRTourTheme(seriesMatch ? seriesMatch[1].trim() : '');

  const cityRe = /(北京|上海|广州|深圳|杭州|南京|合肥|西安|成都|重庆|武汉|长沙|苏州|天津|郑州|青岛|厦门|佛山|常州|宁波|海口|沈阳|福州|聊城|襄阳|乐山|峨眉山|汕头|南宁|[\u4e00-\u9fa5]{2,4}站)/;
  const dateRe = /(?:(20\d{2})[年.\-\/])?(0?[1-9]|1[0-2])[月.\-\/](0?[1-9]|[12]\d|3[01])[日号]?/;
  const venueRe = /([^\n，,。]{2,24}(?:体育馆|体育场|奥体中心|文体中心|文化中心|音乐中心|ECM中心|大草地|音乐秀场|公园|乐园|剧场|Live\s*House|LIVEHOUSE|现场|广场|基地))/i;

  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const rows = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const windowText = [line, lines[i + 1] || ''].join(' ');
    const d = line.match(dateRe);
    const c = line.match(cityRe) || windowText.match(cityRe);
    if (d && c) {
      const y = d[1] || year;
      const m = String(d[2]).padStart(2, '0');
      const day = String(d[3]).padStart(2, '0');
      const dateIso = `${y}-${m}-${day}`;
      const vm = windowText.match(venueRe);
      const venue = vm ? vm[1].trim() : line.replace(c[0], '').replace(d[0], '').trim().slice(0, 24);
      const cityStop = c[1].endsWith('站') ? c[1] : `${c[1]}站`;
      if (!rows.some(r => r.date === dateIso && r.city_or_title === cityStop)) {
        rows.push({
          artist,
          theme,
          city_or_title: cityStop,
          date: dateIso,
          venue,
          category: inferredCategory
        });
      }
    }
  }

  if (rows.length >= 2) return rows;

  const singleDate = text.match(dateRe);
  const dateStr = singleDate ? `${singleDate[1] || year}-${String(singleDate[2]).padStart(2, '0')}-${String(singleDate[3]).padStart(2, '0')}` : '';
  const singleCity = text.match(cityRe);
  const singleVenue = text.match(venueRe);
  const cityStop = singleCity ? (singleCity[1].endsWith('站') ? singleCity[1] : `${singleCity[1]}站`) : '';
  return [{
    artist,
    theme,
    city_or_title: cityStop || theme || '识别场次',
    date: dateStr,
    venue: singleVenue ? singleVenue[1].trim() : '',
    category: inferredCategory
  }];
}

async function recognizePosterShows(posterUrl, onStatus) {
  const status = typeof onStatus === 'function' ? onStatus : () => {};
  const apiKey = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  const models = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.0-flash'];
  const promptText = '你是演出海报信息提取助手。请准确识别图片中的演出场次（若是巡演排期表则列出全部场次，若是单场海报则列1条），仅返回JSON数组，不要任何多余文字：[{"artist":"ONER或成员名","theme":"巡演/活动主题名（如极尽声色、CHILL PARTY、无限未来，音乐节可留空或填系列名）","city_or_title":"城市站名（如北京站）或音乐节全称","date":"YYYY-MM-DD（看不出年份时留空字符串""）","venue":"完整场馆名称","category":"tour|festival|anniversary|fanmeeting|other"}]。注意：不要把票价数字或19:30开演时间当成日期；若海报只写了月日（如8月12日）且看不出年份，date请留空""让我手动补填，绝不要填今天日期；音乐节/嘉年华填 festival，周年派对填 anniversary，见面会/签售填 fanmeeting，晚会/歌会/其他填 other，演唱会/巡演填 tour。';
  let shows = [];
  let aiSucceeded = false;
  let aiError = null;

  if (apiKey && posterUrl.startsWith('data:image/')) {
    const base64 = posterUrl.split(',')[1];
    const mime = posterUrl.split(';')[0].split(':')[1] || 'image/jpeg';

    for (const model of models) {
      try {
        status(`🤖 正在使用 ${model} 识别海报...`);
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
            }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json'
            }
          })
        });
        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          aiError = new Error(`${model} HTTP ${resp.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
          continue;
        }
        const json = await resp.json();
        const txt = String(json.candidates?.[0]?.content?.parts?.[0]?.text || '[]')
          .replace(/```json|```/gi, '')
          .trim();
        const arrMatch = txt.match(/\[[\s\S]*\]/);
        shows = JSON.parse(arrMatch ? arrMatch[0] : txt);
        aiSucceeded = true;
        break;
      } catch (e) {
        aiError = e;
      }
    }
  }

  if (!aiSucceeded) {
    try {
      await window.ensureTesseract();
    } catch (e) {
      throw aiError || e || new Error('这次没识别出来，换个更清晰的图再试一次就好');
    }
    status(aiError
      ? `⚠️ AI 识别失败（${aiError.message}），已自动切换本地中文 OCR...`
      : '🔍 未配置 AI 密钥，正在使用本地中文 OCR 识别（建议配置 Gemini Key 提升艺术字准确率）...');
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
  const inputPoster = (document.getElementById('adm-poster')?.value || '').trim();
  // 优先用手机端预压缩后的 1200px 版本识别；入库仍用 640px 小图
  const posterUrl = (typeof getAdminPosterOcrSource === 'function' ? getAdminPosterOcrSource() : '') || inputPoster;
  if (!posterUrl) return alert('请先上传或填写海报图片！');
  if (typeof beginAdminPanelLock === 'function') beginAdminPanelLock('ocr');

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

    renderOCRBatchList(shows, { posterUrl: inputPoster || posterUrl, sourceName: '当前海报' });
    statusEl.textContent = `✅ 识别完成（共 ${shows.length} 场），请核对后保存。`;
  } catch (e) {
    statusEl.textContent = `❌ 识图失败：${e.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = '🔍 识别海报场次';
    if (typeof isAdminPanelBusy === 'function' && isAdminPanelBusy() && typeof keepAdminPanelOpen === 'function') {
      keepAdminPanelOpen();
    }
    if (typeof endAdminPanelLock === 'function') endAdminPanelLock();
  }
}


let ocrBatchDrafts = [];

// ================= 🏷️ 巡演名 / 城市站 统一拆装规则（批量识图、手填、自动补全共用） =================
// 这些「前缀」不是真正的巡演主题，只是年份 + 艺人名或占位词
const OCR_WEAK_THEME_RE = /^(?:\d{4}\s*)?(?:ONER|岳岳|木子洋|灵超|坤音娱乐|巡演|演唱会|场次)?\s*$/i;

function isWeakTourThemeName(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return true;
  if (text.length < 3) return true;
  if (OCR_WEAK_THEME_RE.test(text)) return true;
  if (/^(?:19|20)\d{2}\s*[A-Za-z\u4e00-\u9fa5]{0,10}$/i.test(text)) return true;
  if (/^(?:ONER|岳岳|木子洋|灵超|坤音娱乐)\s*$/i.test(text)) return true;
  if (/^(?:待定|待定城市|待定场次|未知|识别场次|场次\s*#\d+)$/.test(text)) return true;
  return false;
}

// 「主题 · 城市站」→ { theme, city }；无分隔符时整段视为城市站
function splitTourTitleText(text) {
  const raw = String(text == null ? '' : text).trim();
  if (!raw) return { theme: '', city: '' };
  const parts = raw.split(/[·・]/).map(part => part.trim()).filter(Boolean);
  if (parts.length <= 1) return { theme: '', city: raw };
  return {
    theme: parts.slice(0, -1).join(' · '),
    city: parts[parts.length - 1]
  };
}

function cityStationOf(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  if (/^(?:待定|待定城市|待定场次|未知)$/.test(text)) return '';
  return /站/.test(text) ? text : `${text}站`;
}

function composeOCRBatchTitle(theme, city) {
  const themeName = normalizeOCRTourTheme(theme);
  const cityName = String(city == null ? '' : city).trim();
  const cityStop = cityStationOf(cityName) || cityName;
  if (!themeName && !cityStop) return '';
  if (!themeName) return cityStop;
  if (!cityStop) return themeName;
  if (cityStop.includes(themeName)) return cityStop;
  return `${themeName} · ${cityStop}`;
}

// 入库标题解析：手填标题 > 手填主题 + 城市站 > 识别原文
function resolveOCRBatchTitle(item) {
  const theme = normalizeOCRTourTheme(item && item.theme);
  const city = String(item && item.city || '').trim();
  const manualTitle = String(item && item.title || '').trim();
  const dedupe = value => (typeof dedupeShowTitle === 'function' ? dedupeShowTitle(value, theme) : value);
  if (item && item.manualTitle && manualTitle) return dedupe(manualTitle);
  if (theme) {
    const composed = composeOCRBatchTitle(theme, city);
    if (composed) return dedupe(composed);
  }
  return manualTitle;
}

function ocrBatchEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function isOCRPlaceholderDraft(item) {
  const title = String(item && item.title || '').trim();
  // 场馆允许为空（线上晚会/歌会本来就没有地址），只校验名称
  return !title || title === '识别场次' || /^场次\s*#\d+$/.test(title);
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
    // 没识别出场馆就留空，不再写「场馆待补充」这种假信息
    const venue = typeof window.cleanVenueText === 'function'
      ? window.cleanVenueText((s && s.venue) || '')
      : String((s && s.venue) || '').trim();
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(String((s && s.date) || '').slice(0, 10)) ? String(s.date).slice(0, 10) : '';
    const placeholder = title === '识别场次' || (!theme && !rawCity) || !parsedDate;
    const category = typeof normalizeShowCategory === 'function'
      ? normalizeShowCategory((s && s.category) || '', `${theme} ${title}`)
      : (s && s.category === 'festival' ? 'festival' : inferShowCategoryFromText(`${theme} ${title}`));
    return {
      checked: !placeholder,
      fatal: false,
      incomplete: placeholder,
      error: placeholder ? '' : '',
      artist: String((s && s.artist) || 'ONER').trim() || 'ONER',
      showFormat: 'offline',
      title,
      // 识别初始值快照：三个输入框实时改写的都是本对象，重渲染只读取它，不会再回退
      autoTitle: title,
      theme,
      city: rawCity || '待定城市',
      date: parsedDate,
      venue,
      category,
      posterUrl: String(posterUrl || ''),
      sourceName: String(sourceName || '海报'),
      manualTitle: false,
      manualTheme: false,
      manualCity: false
    };
  });
}

function countOCRBatchDrafts() {
  return ocrBatchDrafts.filter(item => item.checked && !item.fatal && String(item.title || '').trim()).length;
}

// 把「主题 / 城市」联动出来的标题直接写回标题输入框，不重建 DOM，避免焦点与光标丢失
function syncOCRBatchTitleInput(index, value) {
  const listEl = document.getElementById('adm-ocr-batch-list');
  if (!listEl) return;
  const input = listEl.querySelector(`[data-ocr-row="${index}"] [data-ocr-field="title"]`);
  if (input && input.value !== value) input.value = value;
}

// 三个输入框（完整标题 / 系列巡演主题名 / 城市站名）共用：实时写回内存草稿对象
function setOCRBatchDraftField(index, field, value) {
  const item = ocrBatchDrafts[index];
  if (!item) return null;
  const text = String(value == null ? '' : value);
  if (field === 'title') {
    item.title = text;
    item.manualTitle = true;
    const parts = splitTourTitleText(text);
    // 只在主题还缺失/是弱前缀时才从标题回填，绝不覆盖已确认的主题
    if (parts.theme && !item.manualTheme && isWeakTourThemeName(item.theme) && !isWeakTourThemeName(parts.theme)) {
      item.theme = normalizeOCRTourTheme(parts.theme);
    }
    if (parts.city && !item.manualCity) item.city = parts.city;
  } else if (field === 'theme') {
    item.theme = normalizeOCRTourTheme(text);
    item.manualTheme = true;
    if (!item.manualTitle) {
      const composed = composeOCRBatchTitle(item.theme, item.city);
      if (composed) {
        item.title = composed;
        item.autoTitle = composed;
        syncOCRBatchTitleInput(index, composed);
      }
    }
  } else if (field === 'city') {
    item.city = text;
    item.manualCity = true;
    if (!item.manualTitle) {
      const composed = composeOCRBatchTitle(item.theme, item.city);
      if (composed) {
        item.title = composed;
        item.autoTitle = composed;
        syncOCRBatchTitleInput(index, composed);
      }
    }
  } else {
    item[field] = text;
  }
  item.incomplete = isOCRPlaceholderDraft(item);
  updateOCRBatchSaveButton();
  return item;
}
window.setOCRBatchDraftField = setOCRBatchDraftField;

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
      <div class="p-2 rounded-lg bg-white border border-slate-200 space-y-1.5" data-ocr-row="${i}">
        <div class="flex items-start gap-2">
          <input type="checkbox" ${item.checked ? 'checked' : ''} onchange="ocrBatchDrafts[${i}].checked = this.checked; updateOCRBatchSaveButton()" class="mt-1 shrink-0" />
          <div class="w-16 shrink-0">
            <img src="${ocrBatchEsc(item.posterUrl)}" alt="${ocrBatchEsc(item.sourceName || '海报缩略图')}" title="点击放大查看高清海报" onclick="openPosterLightbox(this.src, this.alt)" class="w-10 h-12 rounded object-cover border border-slate-200 bg-slate-50 cursor-zoom-in" />
            <div class="ocr-thumb-file" title="${ocrBatchEsc(item.sourceName || '')}">${ocrBatchEsc(item.sourceName || '')}</div>
          </div>
          <div class="flex-1 min-w-0 space-y-1.5">
            <input type="text" data-ocr-field="title" value="${ocrBatchEsc(item.title)}" placeholder="完整标题（如 极尽声色 · 天津站）" oninput="setOCRBatchDraftField(${i}, 'title', this.value)" class="w-full px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold" />
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input type="text" data-ocr-field="theme" value="${ocrBatchEsc(item.theme || '')}" placeholder="系列 / 巡演主题名（如 极尽声色）" oninput="setOCRBatchDraftField(${i}, 'theme', this.value)" class="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[10.5px] text-slate-700" />
              <input type="text" data-ocr-field="city" value="${ocrBatchEsc(item.city)}" placeholder="城市站名（如 天津站）" oninput="setOCRBatchDraftField(${i}, 'city', this.value)" class="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[10.5px] text-slate-600" />
              <input type="date" value="${ocrBatchEsc(item.date)}" oninput="ocrBatchDrafts[${i}].date = this.value" class="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[10.5px] text-slate-600" />
              <input type="text" value="${ocrBatchEsc(item.venue)}" placeholder="场馆（可留空）" oninput="ocrBatchDrafts[${i}].venue = this.value" class="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[10.5px] text-slate-600" />
              <select onchange="ocrBatchDrafts[${i}].artist = this.value" class="select-clean w-full text-[10.5px]">
                ${['ONER', '岳岳', '木子洋', '灵超', '坤音娱乐'].map(a => `<option value="${a}" ${item.artist === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
              <select onchange="ocrBatchDrafts[${i}].showFormat = this.value" class="select-clean w-full text-[10.5px]" title="线上活动 / 非公开售票 会隐藏交通、出行比价、同款打卡、场馆体验等实体场次功能">
                ${[
                  ['offline', '🏟️ 线下公开'],
                  ['online', '🌐 线上活动'],
                  ['private', '🔒 非公开售票']
                ].map(([key, label]) => `<option value="${key}" ${(item.showFormat || 'offline') === key ? 'selected' : ''}>${label}</option>`).join('')}
              </select>
              <select onchange="ocrBatchDrafts[${i}].category = this.value" class="select-clean w-full text-[10.5px]">
                ${[
                  ['tour', '🎤 演唱会'],
                  ['festival', '🎪 音乐节'],
                  ['anniversary', '🎂 周年派对'],
                  ['fanmeeting', '🤝 见面会'],
                  ['other', '✨ 晚会/歌会/其他']
                ].map(([key, label]) => `<option value="${key}" ${(item.category === 'concert' ? 'tour' : (item.category || 'tour')) === key ? 'selected' : ''}>${label}</option>`).join('')}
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

function showFormatOf(item) {
  const raw = String((item && item.showFormat) || '').trim().toLowerCase();
  if (raw === 'online' || raw === 'private') return raw;
  return typeof normalizeShowFormat === 'function' ? normalizeShowFormat(raw) : 'offline';
}

function buildOCRBatchPayload(item, type, posterUrlOverride) {
  const date = String(item.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const cityRaw = String(item.city || '').trim();
  const city = normalizeOCRTourTheme(cityRaw) || '待定场次';
  const venue = typeof window.cleanVenueText === 'function' ? window.cleanVenueText(item.venue) : String(item.venue || '').trim();
  const posterUrl = String(posterUrlOverride || item.posterUrl || '');
  const themeName = normalizeOCRTourTheme(item.theme);
  // 手填标题 / 手填主题优先：绝不用旧识别前缀或自动拼接覆盖
  const fullTitle = resolveOCRBatchTitle(item) || city;
  const composedTitle = composeOCRBatchTitle(themeName, cityRaw);
  const manualTitleText = String(item.title || '').trim();
  const keepManualTitle = Boolean(item.manualTitle) && Boolean(manualTitleText) && manualTitleText !== composedTitle;
  const seriesName = themeName
    || (typeof normalizeSeriesKey === 'function' ? normalizeSeriesKey(fullTitle) : '');
  const category = typeof normalizeShowCategory === 'function'
    ? normalizeShowCategory(item.category || '', `${themeName} ${fullTitle}`)
    : (item.category === 'festival' ? 'festival' : 'tour');
  if (type === 'archive') {
    return {
      title: `ARCHIVE|${item.artist}|${fullTitle}|${date}`,
      ticket_time: `${date}T19:30`,
      platform: `ARCHIVE:${JSON.stringify({ subType: category, category, venue, posterUrl, theme: seriesName, city, showFormat: showFormatOf(item) })}`,
      poster_url: posterUrl,
      series_name: seriesName,
      show_date: date,
      city,
      venue,
      url: ''
    };
  }
  // 近期演出：默认只写城市站，主题交给 platform.theme 拼「主题 · 城市站」；手填标题才整段写入
  const titleSlot = keepManualTitle ? fullTitle : city;
  return {
    title: `${item.artist}|${titleSlot}|${venue}|${date}|`,
    ticket_time: `${date}T19:30`,
    platform: `META:${JSON.stringify({ rounds: [], subType: category, category, posterUrl, theme: seriesName, city, slot: '', time_slot: '', showFormat: showFormatOf(item) })}`,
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
  const missingDate = chosen.find(item => !/^\d{4}-\d{2}-\d{2}$/.test(String(item.date || '').trim()));
  if (missingDate) return alert(`「${missingDate.sourceName}」缺少有效演出日期，请先补全日期后再保存`);
  const placeholder = chosen.find(item => isOCRPlaceholderDraft(item));
  if (placeholder) return alert(`「${placeholder.sourceName}」仍是识别占位「识别场次」，请先在预览列表补全演出名称`);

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

// ================= 🔧 自动补全残缺巡演名：同系列 / 同年度匹配 + 海报 OCR 兜底 =================
function tourRepairTitleTextOf(item, isArchive) {
  return String((isArchive ? (item && item.title) : (item && item.city)) || '').trim();
}

function tourRepairDateOf(item, isArchive) {
  return String((isArchive ? (item && item.showDate) : (item && item.show_date)) || '').slice(0, 10);
}

// 只收「云端真实 ID」的记录，临时/本机 ID 一律跳过
function collectTourTitleRepairRecords() {
  const out = [];
  const push = (list, isArchive) => {
    (Array.isArray(list) ? list : []).forEach(item => {
      if (!item || item.cloudId == null || String(item.cloudId).trim() === '') return;
      out.push({ item, isArchive });
    });
  };
  push(AppState.cloudTickets, false);
  push(AppState.cloudArchives, true);
  return out;
}

// 判断一条记录是否「缺巡演主题」：主题为空/是年份艺人前缀，或标题只剩「前缀 · 城市站」
function analyzeIncompleteTourTitle(item, isArchive) {
  const text = tourRepairTitleTextOf(item, isArchive);
  if (!text) return null;
  const parts = splitTourTitleText(text);
  const cityText = String(parts.city || text).trim();
  if (!cityText) return null;
  const currentTheme = normalizeOCRTourTheme(item && item.theme);
  const themeOk = !isWeakTourThemeName(currentTheme);
  const prefix = String(parts.theme || '').trim();
  const prefixOk = !prefix || !isWeakTourThemeName(prefix);
  if (themeOk && prefixOk) return null;
  // 标题里已是真实主题 → 直接沿用；否则等同年份 / 同系列补齐
  const titleTheme = prefix && prefixOk ? prefix : '';
  return { cityText, fallbackTheme: themeOk ? currentTheme : titleTheme };
}

// 统计同年份 / 同艺人已完整的巡演主题，取出现次数最多的一条作为补全依据
function buildTourThemeCatalog(records) {
  const byArtistYear = new Map();
  const byYear = new Map();
  const bump = (map, key, theme) => {
    if (!key) return;
    const bucket = map.get(key) || new Map();
    bucket.set(theme, (bucket.get(theme) || 0) + 1);
    map.set(key, bucket);
  };
  (Array.isArray(records) ? records : []).forEach(({ item, isArchive }) => {
    const theme = normalizeOCRTourTheme(item && item.theme);
    if (isWeakTourThemeName(theme)) return;
    const year = tourRepairDateOf(item, isArchive).slice(0, 4);
    bump(byArtistYear, `${String(item.artist || 'ONER').trim()}|${year}`, theme);
    bump(byYear, year, theme);
  });
  const pickTop = bucket => {
    let best = '';
    let bestCount = 0;
    bucket.forEach((count, theme) => {
      if (count > bestCount || (count === bestCount && theme.length > best.length)) {
        best = theme;
        bestCount = count;
      }
    });
    return best;
  };
  return (artist, year) => {
    const scoped = byArtistYear.get(`${String(artist || 'ONER').trim()}|${year}`);
    if (scoped && scoped.size) {
      const hit = pickTop(scoped);
      if (hit) return hit;
    }
    const loose = byYear.get(year);
    return loose && loose.size ? pickTop(loose) : '';
  };
}

// 云端 PATCH：只改 title / platform.theme / series_name，其余 meta 字段原样保留
async function patchTourShowTheme(record, theme, cityStation) {
  const item = record && record.item;
  const id = String(item && item.cloudId != null ? item.cloudId : '').trim();
  if (!id) throw new Error('缺少云端真实 ID');
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('未配置数据库');
  if (typeof adminApi !== 'function') throw new Error('管理员接口未就绪');

  const res = await fetch(`${SUPABASE_URL}/rest/v1/tickets?select=id,title,platform&id=eq.${encodeURIComponent(id)}`, {
    headers: typeof SB_HEADERS !== 'undefined' ? SB_HEADERS : {},
    cache: 'no-store'
  });
  if (!res.ok) throw new Error(`读取原记录失败（HTTP ${res.status}）`);
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) throw new Error('云端记录已不存在');

  const rawPlatform = String(row.platform || '');
  const prefix = rawPlatform.startsWith('ARCHIVE:') ? 'ARCHIVE:' : (rawPlatform.startsWith('META:') ? 'META:' : '');
  let meta = {};
  try { meta = JSON.parse(rawPlatform.slice(prefix.length)); } catch (e) { meta = {}; }
  if (!meta || typeof meta !== 'object') meta = {};
  meta.theme = theme;
  if (cityStation) meta.city = cityStation;

  const rawTitle = String(row.title || '');
  let nextTitle = rawTitle;
  if (record.isArchive || rawTitle.startsWith('ARCHIVE|')) {
    const parts = rawTitle.split('|');
    if (parts.length >= 3) {
      parts[2] = `${theme} · ${cityStation}`;
      nextTitle = parts.join('|');
    }
  } else {
    const parts = rawTitle.split('|');
    if (parts.length >= 4) {
      // 城市站槽位若是「旧前缀 · 城市站」，整段换成干净的城市站，交给 theme 重新拼标题
      parts[1] = /[·・]/.test(parts[1] || '') ? cityStation : (parts[1] || cityStation);
      nextTitle = parts.join('|');
    }
  }

  const payload = { title: nextTitle, platform: `${prefix}${JSON.stringify(meta)}`, series_name: theme };
  await adminApi('updateTicket', payload, id);
  // 同步内存与本地缓存（lite 缓存 / 完整快照），不必整表重拉
  if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(id, payload);
  return payload;
}

async function autoCompleteIncompleteTourTitles() {
  if (typeof canEditContent === 'function' && !canEditContent()) {
    const tip = '请先通过授权邮箱登录或管理员密码解锁';
    if (typeof toastError === 'function') toastError(tip); else alert(tip);
    return;
  }
  const btn = document.getElementById('admin-autocomplete-btn');
  const statusEl = document.getElementById('admin-autocomplete-status');
  const setStatus = text => {
    if (!statusEl) return;
    statusEl.classList.remove('hidden');
    statusEl.textContent = text;
  };

  const records = collectTourTitleRepairRecords();
  const targets = records
    .map(record => ({ ...record, info: analyzeIncompleteTourTitle(record.item, record.isArchive) }))
    .filter(record => record.info);

  if (!targets.length) {
    setStatus('✅ 没有发现残缺巡演名，所有场次标题都完整');
    if (typeof showToast === 'function') showToast('没有发现残缺巡演名');
    return;
  }
  let goAhead = true;
  try {
    goAhead = await confirmModal(`发现 ${targets.length} 条标题缺少巡演主题的场次，将按同年份 / 同系列自动补全（必要时用海报 OCR 识别）。是否继续？`, { okText: "继续", danger: false });
  } catch (e) { goAhead = true; }
  if (!goAhead) {
    setStatus(`已取消，未修改任何场次（共发现 ${targets.length} 条待补全）`);
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在补全...'; }

  const lookupTheme = buildTourThemeCatalog(records);
  let fixed = 0;
  let ocrFixed = 0;
  let ocrTried = 0;
  const failed = [];
  try {
    for (let i = 0; i < targets.length; i += 1) {
      const record = targets[i];
      const { item, isArchive, info } = record;
      const year = tourRepairDateOf(item, isArchive).slice(0, 4);
      setStatus(`正在补全第 ${i + 1} / ${targets.length} 场…`);

      let theme = String(info.fallbackTheme || '').trim();
      let fromPoster = false;
      if (isWeakTourThemeName(theme)) theme = lookupTheme(item.artist, year) || '';
      // 同年份无完整场次可参考 → 用现有海报 OCR 兜底（限次，避免整表跑图）
      if (isWeakTourThemeName(theme) && ocrTried < 12) {
        const poster = String(item.posterUrl || '').trim();
        if (poster && typeof recognizePosterShows === 'function') {
          ocrTried += 1;
          try {
            const shows = await recognizePosterShows(poster);
            const hit = (Array.isArray(shows) ? shows : []).find(show => !isWeakTourThemeName(show && show.theme));
            if (hit) {
              theme = normalizeOCRTourTheme(hit.theme);
              fromPoster = true;
            }
          } catch (e) { /* 单张 OCR 失败不影响其他场次 */ }
        }
      }
      if (isWeakTourThemeName(theme)) {
        failed.push(`${info.cityText}：未找到可参考的巡演名`);
        continue;
      }
      const cityStation = cityStationOf(info.cityText) || info.cityText;
      try {
        await patchTourShowTheme(record, theme, cityStation);
        fixed += 1;
        if (fromPoster) ocrFixed += 1;
      } catch (e) {
        failed.push(`${cityStation}：${e.message || '写入失败'}`);
      }
    }

    if (fixed) {
      if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
      else if (typeof renderShowViews === 'function') renderShowViews();
      if (typeof renderAdminTodoQueue === 'function') renderAdminTodoQueue();
    }
    const summary = `🔧 已补全 ${fixed} 条残缺巡演名`
      + (ocrFixed ? `（其中 ${ocrFixed} 条由海报 OCR 识别补全）` : '')
      + (failed.length ? `，${failed.length} 条未修复` : '');
    setStatus(summary);
    if (typeof showToast === 'function') showToast(summary);
    else alert(summary);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔧 自动补全残缺巡演名'; }
  }
}
window.autoCompleteIncompleteTourTitles = autoCompleteIncompleteTourTitles;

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
  try {
    await window.ensureTesseract();
  } catch (e) { return ''; }
  const normalizedSrc = await loadImageAsDataURL(dataUrl);
  const enhanced = /^data:image\//i.test(normalizedSrc)
    ? await preprocessImageForLocalOCR(normalizedSrc).catch(() => normalizedSrc)
    : normalizedSrc;
  const res = await Tesseract.recognize(enhanced, 'chi_sim+eng');
  return parseArtistTimeSlotFromOCRText(res && res.data ? res.data.text : '');
}
