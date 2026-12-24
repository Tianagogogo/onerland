/* ONERLAND 扫码迁移弹窗 · 公共壳（访客可用；数据只在本机合并，不上传云端） */
(function () {
  'use strict';
  const TABS = [];
  let activeId = '';
  let modal = null;

  function isAllowed() {
    return true;
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function toast(msg, tone) {
    if (typeof window.showToast === 'function') window.showToast(msg, tone || 'info');
    else if (typeof window.showGlobalToast === 'function') window.showGlobalToast(msg);
  }
  function errToast(msg) {
    if (typeof window.toastError === 'function') window.toastError(msg);
    else toast(msg, 'error');
  }
  function register(conf) {
    if (!conf || !conf.id || typeof conf.render !== 'function') return;
    const i = TABS.findIndex(t => t.id === conf.id);
    if (i >= 0) TABS[i] = conf;
    else TABS.push(conf);
  }
  function ensureEntry() {
    // 扫码迁移入口固定在本机数据备份区，不再向页头注入管理员试用按钮
  }
  function ensureModal() {
    if (modal && document.body.contains(modal)) return modal;
    modal = document.createElement('div');
    modal.id = 'admin-beta-modal';
    modal.className = 'ab-modal hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'ONERLAND 扫码迁移');
    modal.innerHTML = `<div class="ab-shell chronicle-card">
      <div class="ab-head">
        <div><h3 class="ab-title">📲 扫码迁移（票夹＋足迹）</h3><p class="ab-sub">只搬票夹与足迹，不是全量备份；二维码 / 文件迁移，数据只在本机合并，不上传云端</p></div>
        <button type="button" class="ab-close" data-ab-close aria-label="关闭">✕</button>
      </div>
      <div class="ab-tabs" role="tablist"></div>
      <div class="ab-body" id="ab-body"></div>
    </div>`;
    modal.addEventListener('click', ev => {
      if (ev.target === modal || ev.target.closest('[data-ab-close]')) close();
    });
    document.body.appendChild(modal);
    return modal;
  }
  function renderTabs() {
    if (!modal) return;
    const tabsEl = modal.querySelector('.ab-tabs');
    if (!tabsEl) return;
    tabsEl.innerHTML = TABS.map(t => `<button type="button" class="ab-tab${t.id === activeId ? ' is-active' : ''}" role="tab" aria-selected="${t.id === activeId}" data-ab-tab="${esc(t.id)}">${esc(t.label || t.id)}</button>`).join('');
    tabsEl.querySelectorAll('[data-ab-tab]').forEach(btn => btn.addEventListener('click', () => show(btn.dataset.abTab)));
  }
  function show(id) {
    if (!isAllowed()) { close(); return false; }
    const conf = TABS.find(t => t.id === id) || TABS[0];
    if (!conf) return false;
    activeId = conf.id;
    const box = ensureModal();
    renderTabs();
    const body = box.querySelector('#ab-body');
    body.innerHTML = '';
    try { conf.render(body, { esc, toast, errToast }); } catch (e) { body.innerHTML = `<p class="ab-empty">加载失败：${esc(e && e.message ? e.message : '未知错误')}</p>`; }
    box.classList.remove('hidden');
    document.body.classList.add('ab-modal-open');
    return true;
  }
  function open(tabId) {
    if (!isAllowed()) return false;
    ensureEntry();
    return show(tabId || activeId || (TABS[0] && TABS[0].id));
  }
  function close() {
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('ab-modal-open');
    document.dispatchEvent(new CustomEvent('admin-beta-close'));
  }
  function refresh() {
    ensureEntry();
    if (!isAllowed()) { close(); }
    else if (modal && !modal.classList.contains('hidden')) show(activeId);
    document.dispatchEvent(new CustomEvent('admin-beta-change', { detail: { allowed: isAllowed() } }));
  }

  window.AdminBeta = {
    isAllowed,
    register,
    open,
    close,
    refresh,
    get activeTab() { return activeId; },
    tabs: TABS,
    esc,
    toast,
    errToast
  };

  document.addEventListener('onerland:auth-change', refresh);
  document.addEventListener('DOMContentLoaded', refresh);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ensureEntry(); });
  if (document.readyState !== 'loading') setTimeout(refresh, 0);
})();