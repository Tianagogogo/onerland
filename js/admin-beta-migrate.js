/* ONERLAND 管理员试用 · 3 扫码迁移（票夹 + 足迹；分片 QR / 导出文件，导入前预览确认后合并） */
(function () {
  'use strict';
  const STORE = { wallet: [], footprints: [], pending: null, qr: { frames: [], index: 0, sid: '' }, scan: { chunks: new Map(), total: 0, sid: '' }, camera: { stream: null, raf: 0 } };
  const CHUNK = 700;
  const MAX_QR_BYTES = 1800000;
  const MAX_FRAMES = 90;

  function allowed() { return Boolean(window.AdminBeta && AdminBeta.isAllowed()); }
  function lsGet(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch (e) { return fallback; } }
  function footKey() { return (window.LOCAL_KEYS && LOCAL_KEYS.FOOTPRINTS) || 'onerland_local_footprints_v1'; }
  function loadLib(name, ver, file, globalName) {
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    if (window.ONER_LIB && typeof window.ONER_LIB.loadLib === 'function') return window.ONER_LIB.loadLib(name, ver, file, globalName);
    return Promise.reject(new Error('组件加载器未就绪，请刷新重试'));
  }
  function bytesToB64(bytes) { let s = ''; const arr = new Uint8Array(bytes); const step = 0x8000; for (let i = 0; i < arr.length; i += step) s += String.fromCharCode.apply(null, arr.subarray(i, i + step)); return btoa(s); }
  function b64ToBytes(text) { const s = atob(text); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
  async function gzip(text) {
    if (typeof CompressionStream === 'undefined') return { text, gz: false };
    const cs = new CompressionStream('gzip');
    const blob = new Blob([new TextEncoder().encode(text)]);
    const buf = await new Response(blob.stream().pipeThrough(cs)).arrayBuffer();
    return { text: bytesToB64(new Uint8Array(buf)), gz: true };
  }
  async function gunzipIfNeed(b64, gz) {
    const bytes = b64ToBytes(b64);
    if (!gz) return new TextDecoder().decode(bytes);
    if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持分片解压，请用「导出迁移文件」方式导入');
    const ds = new DecompressionStream('gzip');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new TextDecoder().decode(new Uint8Array(buf));
  }
  async function collectData() {
    let wallet = [];
    try { if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
    try { wallet = (typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || []; } catch (e) { wallet = []; }
    let footprints = [];
    try { footprints = (Array.isArray(window.AppState && AppState.footprints) ? AppState.footprints : lsGet(footKey(), [])) || []; } catch (e) { footprints = []; }
    return { v: 1, exportedAt: new Date().toISOString(), wallet, footprints };
  }
  function randomSid() { const a = new Uint8Array(3); crypto.getRandomValues(a); return Array.from(a).map(x => x.toString(36)).join('').slice(0, 5); }

  function downloadPayload(data) {
    const payload = { app: 'onerland', kind: 'admin-beta-migrate', schema: 1, exportedAt: new Date().toISOString(), counts: { wallet: data.wallet.length, footprints: data.footprints.length }, data };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `onerland-migration-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function parseFrame(text) {
    const parts = String(text || '').split('|');
    if (parts.length !== 8 || parts[0] !== 'ONERLAND-MIGRATE' || parts[1] !== '1') return null;
    const i = Number(parts[4]), n = Number(parts[5]), total = Number(parts[6]);
    if (!Number.isInteger(i) || !Number.isInteger(n) || n < 1 || n > MAX_FRAMES || i < 0 || i >= n || !Number.isFinite(total)) return null;
    return { gz: parts[2] === 'g', sid: parts[3], i, n, total, chunk: parts[7] };
  }
  async function drawQr(canvas, text) {
    await loadLib('qrcode-generator', '1.4.4', 'qrcode.js', null);
    const qr = window.qrcode(0, 'M');
    qr.addData(text); qr.make();
    const count = qr.getModuleCount(), size = 340, pad = 20, cell = (size - pad * 2) / count;
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) ctx.fillRect(Math.round(pad + c * cell), Math.round(pad + r * cell), Math.ceil(cell), Math.ceil(cell));
  }
  function frameCounts(data) { return `票夹 ${data.wallet.length} 张 · 足迹 ${data.footprints.length} 条`; }
  function renderPreview(host, h) {
    const p = STORE.pending;
    if (!p) { host.innerHTML = ''; return; }
    const walletLocal = new Map(((typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || []).map(r => [String(r.id), r]));
    const fpLocal = new Map((lsGet(footKey(), []) || []).map(r => [String(r && r.id), r]));
    const wc = p.wallet.filter(r => r && r.id && walletLocal.has(String(r.id))).length;
    const wNew = p.wallet.filter(r => r && r.id && !walletLocal.has(String(r.id))).length;
    const fc = p.footprints.filter(r => r && r.id != null && fpLocal.has(String(r.id))).length;
    const fNew = p.footprints.filter(r => r && r.id != null && !fpLocal.has(String(r.id))).length;
    host.innerHTML = `<div class="ab-preview chronicle-card">
      <h4>导入前预览</h4>
      <p><b>票夹</b>：共 ${p.wallet.length} 张，新增 ${wNew}，本机已有同 ID ${wc}（默认跳过，不覆盖）</p>
      <p><b>足迹</b>：共 ${p.footprints.length} 条，新增 ${fNew}，本机已有同 ID ${fc}（默认跳过，不覆盖）</p>
      <label class="ab-check"><input type="checkbox" id="ab-mig-overwrite" /> 同 ID 冲突时用导入数据覆盖本机（票夹会保留本机票根图；默认不勾选）</label>
      <div class="ab-actions"><button type="button" class="ab-primary" id="ab-mig-confirm">确认合并导入</button><button type="button" class="ab-soft" id="ab-mig-cancel">取消</button></div>
      <p class="ab-msg" id="ab-mig-msg"></p>
    </div>`;
    host.querySelector('#ab-mig-cancel').addEventListener('click', () => { STORE.pending = null; renderPreview(host, h); });
    host.querySelector('#ab-mig-confirm').addEventListener('click', async () => {
      const overwrite = Boolean(host.querySelector('#ab-mig-overwrite').checked);
      const msg = host.querySelector('#ab-mig-msg');
      const btn = host.querySelector('#ab-mig-confirm');
      if (btn.disabled) return;
      const ok = typeof confirmModal === 'function'
        ? await confirmModal(`将合并导入：票夹 ${p.wallet.length} 张、足迹 ${p.footprints.length} 条。${overwrite ? '同 ID 冲突会用导入数据覆盖本机。' : '同 ID 冲突保留本机，不覆盖。'}\n确认继续？`, { okText: '合并导入', danger: overwrite })
        : window.confirm('确认合并导入？');
      if (!ok) return;
      btn.disabled = true;
      msg.textContent = '正在合并…';
      try {
        const result = await mergeImport(p, overwrite);
        STORE.pending = null;
        renderPreview(host, h);
        h.toast(`迁移完成：票夹新增 ${result.walletAdded} / 更新 ${result.walletUpdated}，足迹新增 ${result.fpAdded} / 更新 ${result.fpUpdated}`);
      } catch (e) { msg.textContent = '合并失败：' + (e && e.message ? e.message : '未知错误'); btn.disabled = false; }
    });
  }
  async function mergeImport(p, overwrite) {
    const stamp = v => Number((v && (v.updatedAtMs || v.updatedAt || v.createdAt)) || 0) || 0;
    const walletLocal = new Map(((typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || []).map(r => [String(r.id), r]));
    let walletAdded = 0, walletUpdated = 0;
    for (const rec of p.wallet) {
      if (!rec || rec.id == null) continue;
      const mine = walletLocal.get(String(rec.id));
      if (!mine) { await window.putTicketWalletRecord(rec); walletAdded += 1; }
      else if (overwrite) {
        const merged = Object.assign({}, mine, rec);
        ['thumb', 'full', 'ticketImage'].forEach(k => { if (!rec[k] && mine[k]) merged[k] = mine[k]; });
        await window.putTicketWalletRecord(merged); walletUpdated += 1;
      }
    }
    try { if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
    let fps = lsGet(footKey(), []);
    if (!Array.isArray(fps)) fps = [];
    const fpMap = new Map(fps.map(r => [String(r && r.id), r]));
    let fpAdded = 0, fpUpdated = 0;
    for (const rec of p.footprints) {
      if (!rec || rec.id == null) continue;
      const k = String(rec.id), mine = fpMap.get(k);
      if (!mine) { fps.push(rec); fpMap.set(k, rec); fpAdded += 1; }
      else if (overwrite && stamp(rec) >= stamp(mine)) { const idx = fps.findIndex(x => String(x && x.id) === k); if (idx >= 0) fps[idx] = Object.assign({}, mine, rec); fpMap.set(k, fps[idx]); fpUpdated += 1; }
    }
    if (fpAdded || fpUpdated) {
      try { localStorage.setItem(footKey(), JSON.stringify(fps)); } catch (e) { /* ignore */ }
      if (window.AppState) AppState.footprints = fps;
      try { if (typeof window.notifyFootprintsChanged === 'function') window.notifyFootprintsChanged({ reason: 'import' }); } catch (e) { /* ignore */ }
      try { if (typeof window.renderFootprintPage === 'function') window.renderFootprintPage(); } catch (e) { /* ignore */ }
      try { if (typeof window.renderHomeDashboard === 'function') window.renderHomeDashboard(); } catch (e) { /* ignore */ }
    }
    try { if (typeof window.renderTicketWallet === 'function') window.renderTicketWallet(); } catch (e) { /* ignore */ }
    return { walletAdded, walletUpdated, fpAdded, fpUpdated };
  }
  async function acceptFrame(text, ui) {
    const f = parseFrame(text);
    if (!f) return false;
    if (STORE.scan.sid !== f.sid) { STORE.scan = { chunks: new Map(), total: f.n, sid: f.sid }; }
    STORE.scan.chunks.set(f.i, f.chunk);
    if (ui && ui.progress) ui.progress.textContent = `已扫描 ${STORE.scan.chunks.size} / ${f.n} 片（同一批不要混扫旧码）`;
    if (STORE.scan.chunks.size < f.n) return false;
    let joined = '';
    for (let i = 0; i < f.n; i++) {
      if (!STORE.scan.chunks.has(i)) return false;
      joined += STORE.scan.chunks.get(i);
    }
    if (joined.length !== f.total) { if (ui && ui.msg) ui.msg.textContent = '二维码分片总长度不一致，请重新生成后再扫'; return false; }
    try {
      const json = await gunzipIfNeed(joined, f.gz);
      const data = JSON.parse(json);
      if (!data || !Array.isArray(data.wallet) || !Array.isArray(data.footprints)) throw new Error('数据格式不正确');
      STORE.pending = { wallet: data.wallet, footprints: data.footprints };
      STORE.scan = { chunks: new Map(), total: 0, sid: '' };
      if (ui && ui.onReady) ui.onReady();
      return true;
    } catch (e) { if (ui && ui.msg) ui.msg.textContent = '解析失败：' + (e && e.message ? e.message : '数据损坏'); return false; }
  }
  function stopCamera(video) {
    if (STORE.camera.stream) { try { STORE.camera.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* ignore */ } }
    STORE.camera.stream = null;
    if (STORE.camera.raf) { cancelAnimationFrame(STORE.camera.raf); STORE.camera.raf = 0; }
    if (video) { try { video.srcObject = null; } catch (e) { /* ignore */ } }
  }
  async function startCamera(video, canvas, ui) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('当前浏览器不支持摄像头扫码，请上传二维码截图');
    await loadLib('jsqr', '1.4.0', 'dist/jsQR.js', 'jsQR');
    stopCamera(video);
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    STORE.camera.stream = stream;
    video.srcObject = stream; video.setAttribute('playsinline', ''); video.muted = true;
    await video.play();
    let last = 0;
    const tick = async ts => {
      if (!STORE.camera.stream) return;
      if (ts - last > 260 && video.readyState >= 2) {
        last = ts;
        const w = video.videoWidth, hgt = video.videoHeight;
        if (w && hgt) {
          const scale = Math.min(1, 720 / Math.max(w, hgt));
          canvas.width = Math.round(w * scale); canvas.height = Math.round(hgt * scale);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const qr = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
          if (qr && qr.data) { const done = await acceptFrame(qr.data, ui); if (done) { stopCamera(video); return; } }
        }
      }
      STORE.camera.raf = requestAnimationFrame(tick);
    };
    STORE.camera.raf = requestAnimationFrame(tick);
  }
  async function decodeImageFile(file) {
    await loadLib('jsqr', '1.4.0', 'dist/jsQR.js', 'jsQR');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = url; });
      const c = document.createElement('canvas');
      const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height);
      return window.jsQR(d.data, d.width, d.height) || null;
    } finally { URL.revokeObjectURL(url); }
  }

  function render(body, h) {
    if (!allowed()) { body.innerHTML = '<p class="ab-empty">仅管理员可用</p>'; return; }
    const esc = h.esc;
    body.innerHTML = `<div class="ab-panel ab-migrate-panel">
      <div class="ab-two-col">
        <section class="ab-subcard">
          <h4>1. 本机生成迁移码</h4>
          <p class="ab-note">把本机票夹与足迹打包，小数据自动分片成二维码；数据量大时改用导出迁移文件。文件含票根图，请勿发给他人。</p>
          <div class="ab-actions"><button type="button" class="ab-primary" id="ab-mig-gen">生成二维码</button><button type="button" class="ab-soft" id="ab-mig-export">导出迁移文件</button></div>
          <div id="ab-mig-qr-area" class="ab-qr-area"></div>
        </section>
        <section class="ab-subcard">
          <h4>2. 另一台设备扫码 / 选图导入</h4>
          <p class="ab-note">可摄像头扫码，或上传二维码截图；多片时逐张扫完自动拼合。导入前先预览，确认后才合并。</p>
          <div class="ab-actions">
            <button type="button" class="ab-primary" id="ab-mig-cam">开启摄像头扫码</button>
            <label class="ab-soft ab-file-btn">上传二维码截图<input id="ab-mig-qr-file" type="file" accept="image/*" multiple /></label>
            <label class="ab-soft ab-file-btn">导入迁移文件<input id="ab-mig-file" type="file" accept="application/json,.json" /></label>
          </div>
          <video id="ab-mig-video" class="ab-cam-video hidden" playsinline muted></video>
          <canvas id="ab-mig-scan-canvas" class="hidden"></canvas>
          <p class="ab-msg" id="ab-mig-scan-msg"></p>
          <div id="ab-mig-preview"></div>
        </section>
      </div>
    </div>`;
    const qrArea = body.querySelector('#ab-mig-qr-area');
    const preview = body.querySelector('#ab-mig-preview');
    const scanMsg = body.querySelector('#ab-mig-scan-msg');
    const progress = { textContent: '' };
    const ui = { progress, msg: scanMsg, onReady: () => { renderPreview(preview, h); scanMsg.textContent = '二维码接收完成，请核对预览后确认合并。'; } };
    const stop = () => stopCamera(body.querySelector('#ab-mig-video'));

    body.querySelector('#ab-mig-export').addEventListener('click', async () => {
      h.toast('正在整理本机数据…');
      downloadPayload(await collectData());
    });
    body.querySelector('#ab-mig-gen').addEventListener('click', async () => {
      const btn = body.querySelector('#ab-mig-gen');
      btn.disabled = true; qrArea.innerHTML = '<p class="ab-note">正在打包并生成二维码…</p>';
      try {
        const data = await collectData();
        const json = JSON.stringify(data);
        const packed = await gzip(json);
        if (packed.text.length > MAX_QR_BYTES || json.length > 2600000) {
          qrArea.innerHTML = `<p class="ab-warn">数据量较大（${esc(frameCounts(data))}，压缩后仍超过二维码容量）。请改用「导出迁移文件」传到另一台设备导入。</p>`;
          return;
        }
        const sid = randomSid();
        const frames = [];
        const n = Math.ceil(packed.text.length / CHUNK) || 1;
        if (n > MAX_FRAMES) { qrArea.innerHTML = '<p class="ab-warn">分片数过多，请改用「导出迁移文件」导入。</p>'; return; }
        for (let i = 0; i < n; i++) frames.push(`ONERLAND-MIGRATE|1|${packed.gz ? 'g' : 'r'}|${sid}|${i}|${n}|${packed.text.length}|${packed.text.slice(i * CHUNK, (i + 1) * CHUNK)}`);
        STORE.qr = { frames, index: 0, sid };
        qrArea.innerHTML = `<div class="ab-qr-stage"><canvas id="ab-mig-qr-canvas" class="ab-qr-canvas"></canvas>
          <div class="ab-qr-meta" id="ab-mig-qr-meta"></div>
          <div class="ab-actions"><button type="button" class="ab-soft" id="ab-mig-prev">上一张</button><button type="button" class="ab-soft" id="ab-mig-next">下一张</button></div>
          <p class="ab-note">本机共 ${esc(frameCounts(data))}。请按顺序在另一台设备逐张扫描。</p></div>`;
        const canvas = qrArea.querySelector('#ab-mig-qr-canvas');
        const meta = qrArea.querySelector('#ab-mig-qr-meta');
        const paint = async () => {
          const i = STORE.qr.index, total = STORE.qr.frames.length;
          meta.textContent = `第 ${i + 1} / ${total} 片`;
          try { await drawQr(canvas, STORE.qr.frames[i]); } catch (e) { meta.textContent = '二维码组件加载失败：' + (e && e.message ? e.message : '请检查网络'); }
        };
        qrArea.querySelector('#ab-mig-prev').addEventListener('click', () => { STORE.qr.index = (STORE.qr.index - 1 + STORE.qr.frames.length) % STORE.qr.frames.length; paint(); });
        qrArea.querySelector('#ab-mig-next').addEventListener('click', () => { STORE.qr.index = (STORE.qr.index + 1) % STORE.qr.frames.length; paint(); });
        await paint();
      } catch (e) { qrArea.innerHTML = `<p class="ab-warn">生成失败：${esc(e && e.message ? e.message : '未知错误')}</p>`; }
      finally { btn.disabled = false; }
    });
    body.querySelector('#ab-mig-cam').addEventListener('click', async () => {
      const video = body.querySelector('#ab-mig-video');
      const c = body.querySelector('#ab-mig-scan-canvas');
      const btn = body.querySelector('#ab-mig-cam');
      if (STORE.camera.stream) { stop(); btn.textContent = '开启摄像头扫码'; scanMsg.textContent = '已停止摄像头'; return; }
      scanMsg.textContent = '正在请求摄像头…';
      try { await startCamera(video, c, ui); video.classList.remove('hidden'); btn.textContent = '停止摄像头'; scanMsg.textContent = '对准二维码，保持稳定…'; }
      catch (e) { scanMsg.textContent = '摄像头不可用：' + (e && e.message ? e.message : '请改用上传截图'); }
    });
    body.querySelector('#ab-mig-qr-file').addEventListener('change', async ev => {
      const files = Array.from(ev.target.files || []);
      ev.target.value = '';
      if (!files.length) return;
      try {
        for (const f of files) {
          const qr = await decodeImageFile(f);
          if (!qr || !qr.data) { scanMsg.textContent = `未识别到二维码：${f.name}`; continue; }
          await acceptFrame(qr.data, ui);
        }
      } catch (e) { scanMsg.textContent = '识别失败：' + (e && e.message ? e.message : '请重试'); }
    });
    body.querySelector('#ab-mig-file').addEventListener('change', async ev => {
      const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      try {
        const payload = JSON.parse(await file.text());
        if (!payload || payload.kind !== 'admin-beta-migrate' || !payload.data || !Array.isArray(payload.data.wallet) || !Array.isArray(payload.data.footprints)) throw new Error('不是有效的 ONERLAND 迁移文件');
        STORE.pending = { wallet: payload.data.wallet, footprints: payload.data.footprints };
        renderPreview(preview, h);
        scanMsg.textContent = '迁移文件已读取，请核对预览后确认合并。';
      } catch (e) { scanMsg.textContent = '文件读取失败：' + (e && e.message ? e.message : '格式不正确'); }
    });
    document.addEventListener('admin-beta-close', stop, { once: true });
  }

  function injectWalletButton() {
    const bar = document.querySelector('#ticket-wallet-modal .tw-top-shortcuts');
    if (!bar) return;
    let btn = bar.querySelector('#admin-beta-migrate-btn');
    if (!allowed()) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'admin-beta-migrate-btn';
      btn.className = 'tour-action-btn tour-action-btn--mini font-semibold';
      btn.textContent = '📲 扫码迁移';
      btn.title = '票夹 / 足迹扫码迁移（管理员试用）';
      btn.addEventListener('click', ev => { ev.stopPropagation(); AdminBeta.open('migrate'); });
      bar.insertBefore(btn, bar.firstChild);
    }
  }

  if (window.AdminBeta) {
    AdminBeta.register({ id: 'migrate', label: '📲 扫码迁移', render });
    document.addEventListener('admin-beta-change', injectWalletButton);
    const obs = new MutationObserver(() => injectWalletButton());
    document.addEventListener('DOMContentLoaded', () => {
      injectWalletButton();
      const modal = document.getElementById('ticket-wallet-modal');
      if (modal) obs.observe(modal, { childList: true });
    });
  }
})();