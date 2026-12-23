/* ONERLAND 管理员试用 · 2 同担口令（用户自设，本地盐+P BKDF2 哈希，不存明文、不写死口令） */
(function () {
  'use strict';
  const KEY = 'onerland_admin_beta_pass_v1';
  const SESSION_KEY = 'onerland_admin_beta_pass_session_v1';
  const CONTENT_KEY = 'onerland_admin_beta_secret_content_v1';
  const ITERATIONS = 150000;
  const DEFAULT_CONTENT = '这里是同担口令解锁的隐藏小内容：谢谢你来 ONERLAND，每一场现场都算数，下一次舞台见。';
  let busy = false;

  function allowed() { return Boolean(window.AdminBeta && AdminBeta.isAllowed()); }
  function readSettings() {
    try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); return o && o.v === 1 && o.salt && o.hash ? o : null; } catch (e) { return null; }
  }
  function saveSettings(obj) { try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch (e) { /* ignore */ } }
  function b64(bytes) { let s = ''; const arr = new Uint8Array(bytes); for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]); return btoa(s); }
  function unb64(text) { const s = atob(text); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
  function safeEqual(a, b) {
    const x = String(a || ''), y = String(b || '');
    let diff = x.length ^ y.length;
    const n = Math.max(x.length, y.length);
    for (let i = 0; i < n; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
    return diff === 0;
  }
  async function hashPassword(password, saltBytes, iterations) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: iterations || ITERATIONS, hash: 'SHA-256' }, baseKey, 256);
    return b64(new Uint8Array(bits));
  }
  async function verify(password) {
    const cfg = readSettings();
    if (!cfg) return false;
    try {
      const got = await hashPassword(password, unb64(cfg.salt), cfg.iter || ITERATIONS);
      return safeEqual(got, cfg.hash);
    } catch (e) { return false; }
  }
  function sessionUnlocked() { try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch (e) { return false; } }
  function setSessionUnlocked(v) { try { if (v) sessionStorage.setItem(SESSION_KEY, '1'); else sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ } }
  function getContent() { try { return localStorage.getItem(CONTENT_KEY) || DEFAULT_CONTENT; } catch (e) { return DEFAULT_CONTENT; } }

  function render(body, h) {
    if (!allowed()) { body.innerHTML = '<p class="ab-empty">仅管理员可用</p>'; return; }
    const esc = h.esc;
    const cfg = readSettings();
    const unlocked = Boolean(cfg) && sessionUnlocked();

    if (!cfg) {
      body.innerHTML = `<div class="ab-panel ab-pass-panel">
        <h4>设置同担口令</h4>
        <p class="ab-note">首次使用由你自设口令。本机只保存随机盐与 PBKDF2-SHA256 哈希，不保存明文；口令不会出现在代码里。</p>
        <label class="ab-field"><span>新口令（4–64 位）</span><input id="ab-pass-new" type="password" autocomplete="new-password" maxlength="64" /></label>
        <label class="ab-field"><span>再次输入确认</span><input id="ab-pass-confirm" type="password" autocomplete="new-password" maxlength="64" /></label>
        <div class="ab-actions"><button type="button" class="ab-primary" id="ab-pass-set">保存口令</button></div>
        <p class="ab-msg" id="ab-pass-msg" role="status"></p>
      </div>`;
      body.querySelector('#ab-pass-set').addEventListener('click', async () => {
        if (busy) return;
        const p = body.querySelector('#ab-pass-new').value;
        const c = body.querySelector('#ab-pass-confirm').value;
        const msg = body.querySelector('#ab-pass-msg');
        if (p.length < 4 || p.length > 64) { msg.textContent = '口令需为 4–64 位'; return; }
        if (p !== c) { msg.textContent = '两次输入不一致'; return; }
        if (!window.crypto || !crypto.subtle) { msg.textContent = '当前环境不支持安全哈希，请使用 HTTPS 或 localhost 打开'; return; }
        busy = true;
        try {
          const salt = crypto.getRandomValues(new Uint8Array(16));
          const hash = await hashPassword(p, salt, ITERATIONS);
          saveSettings({ v: 1, salt: b64(salt), iter: ITERATIONS, hash, updatedAt: Date.now() });
          setSessionUnlocked(true);
          h.toast('同担口令已设置，仅本机保存哈希');
          render(body, h);
        } catch (e) { msg.textContent = '保存失败，请重试'; }
        finally { busy = false; }
      });
      return;
    }

    if (!unlocked) {
      body.innerHTML = `<div class="ab-panel ab-pass-panel">
        <h4>输入同担口令</h4>
        <p class="ab-note">口令仅在本机校验。输入错误时只提示「口令不正确」，不透露任何提示。</p>
        <label class="ab-field"><span>口令</span><input id="ab-pass-input" type="password" autocomplete="current-password" maxlength="64" /></label>
        <div class="ab-actions"><button type="button" class="ab-primary" id="ab-pass-verify">解锁隐藏内容</button></div>
        <p class="ab-msg" id="ab-pass-msg" role="status"></p>
      </div>`;
      const doVerify = async () => {
        if (busy) return;
        const p = body.querySelector('#ab-pass-input').value;
        const msg = body.querySelector('#ab-pass-msg');
        busy = true;
        try {
          const ok = await verify(p);
          if (!ok) { msg.textContent = '口令不正确'; body.querySelector('#ab-pass-input').value = ''; return; }
          setSessionUnlocked(true);
          render(body, h);
        } catch (e) { msg.textContent = '口令不正确'; }
        finally { busy = false; }
      };
      body.querySelector('#ab-pass-verify').addEventListener('click', doVerify);
      body.querySelector('#ab-pass-input').addEventListener('keydown', ev => { if (ev.key === 'Enter') doVerify(); });
      return;
    }

    body.innerHTML = `<div class="ab-panel ab-pass-panel">
      <div class="ab-pass-unlocked-badge">🔓 同担口令已解锁（本标签页有效）</div>
      <h4>隐藏小内容</h4>
      <p class="ab-secret-content" id="ab-secret-content">${esc(getContent())}</p>
      <label class="ab-field"><span>修改隐藏内容</span><textarea id="ab-secret-edit" rows="3" maxlength="600">${esc(getContent())}</textarea></label>
      <div class="ab-actions">
        <button type="button" class="ab-primary" id="ab-secret-save">保存内容</button>
        <button type="button" class="ab-soft" id="ab-pass-lock">锁定</button>
      </div>
      <details class="ab-details"><summary>修改 / 重置口令</summary>
        <label class="ab-field"><span>当前口令</span><input id="ab-pass-old" type="password" autocomplete="current-password" maxlength="64" /></label>
        <label class="ab-field"><span>新口令（4–64 位）</span><input id="ab-pass-new2" type="password" autocomplete="new-password" maxlength="64" /></label>
        <div class="ab-actions">
          <button type="button" class="ab-primary" id="ab-pass-change">校验当前口令并修改</button>
          <button type="button" class="ab-danger" id="ab-pass-reset">校验后重置口令</button>
        </div>
        <p class="ab-note">重置会清除本机口令哈希，下次重新设置；必须先用当前口令校验。</p>
      </details>
      <p class="ab-msg" id="ab-pass-msg2" role="status"></p>
    </div>`;
    body.querySelector('#ab-secret-save').addEventListener('click', () => {
      const text = body.querySelector('#ab-secret-edit').value.trim() || DEFAULT_CONTENT;
      try { localStorage.setItem(CONTENT_KEY, text); } catch (e) { /* ignore */ }
      body.querySelector('#ab-secret-content').textContent = text;
      h.toast('隐藏内容已保存');
    });
    body.querySelector('#ab-pass-lock').addEventListener('click', () => { setSessionUnlocked(false); render(body, h); });
    body.querySelector('#ab-pass-change').addEventListener('click', async () => {
      if (busy) return;
      const oldP = body.querySelector('#ab-pass-old').value;
      const newP = body.querySelector('#ab-pass-new2').value;
      const msg = body.querySelector('#ab-pass-msg2');
      if (newP.length < 4 || newP.length > 64) { msg.textContent = '新口令需为 4–64 位'; return; }
      busy = true;
      try {
        if (!await verify(oldP)) { msg.textContent = '口令不正确'; return; }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const hash = await hashPassword(newP, salt, ITERATIONS);
        saveSettings({ v: 1, salt: b64(salt), iter: ITERATIONS, hash, updatedAt: Date.now() });
        setSessionUnlocked(true);
        h.toast('同担口令已修改');
        render(body, h);
      } catch (e) { msg.textContent = '口令不正确'; }
      finally { busy = false; }
    });
    body.querySelector('#ab-pass-reset').addEventListener('click', async () => {
      if (busy) return;
      const oldP = body.querySelector('#ab-pass-old').value;
      const msg = body.querySelector('#ab-pass-msg2');
      busy = true;
      try {
        if (!await verify(oldP)) { msg.textContent = '口令不正确'; return; }
        try { localStorage.removeItem(KEY); sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
        h.toast('本机口令已重置，请重新设置');
        render(body, h);
      } catch (e) { msg.textContent = '口令不正确'; }
      finally { busy = false; }
    });
  }

  if (window.AdminBeta) {
    AdminBeta.register({ id: 'passphrase', label: '🔐 同担口令', render });
    document.addEventListener('admin-beta-close', () => { /* keep session unlocked */ });
  }
})();