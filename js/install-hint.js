/* 📲 手机端首次访问的「添加到主屏幕」轻提醒；电脑端与独立模式不弹出 */
(function () {
  'use strict';

  const DISMISS_KEY = 'onerland_pwa_tip_dismissed';
  let deferredPrompt = null;
  let banner = null;

  function readDismissed() {
    try { return window.localStorage.getItem(DISMISS_KEY) === '1'; } catch (e) { return false; }
  }

  function writeDismissed() {
    try { window.localStorage.setItem(DISMISS_KEY, '1'); } catch (e) { /* storage disabled */ }
  }

  function clearDismissed() {
    try { window.localStorage.removeItem(DISMISS_KEY); } catch (e) { /* storage disabled */ }
  }

  function isMobileViewport() {
    return Boolean(window.matchMedia && window.matchMedia('(max-width: 639.98px)').matches);
  }

  function isStandalone() {
    try {
      if (window.navigator.standalone) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function embeddedBrowser() {
    const ua = window.navigator.userAgent || '';
    return /MicroMessenger|Weibo/i.test(ua);
  }

  function iosBrowser() {
    return /iPhone|iPad|iPod/i.test(window.navigator.userAgent || '');
  }

  function canAutoShow(force) {
    return Boolean(force || (!readDismissed() && isMobileViewport() && !isStandalone()));
  }

  function environment() {
    if (deferredPrompt) return 'native';
    if (embeddedBrowser()) return 'embedded';
    if (iosBrowser()) return 'ios';
    return 'other';
  }

  function bannerCopy() {
    const env = environment();
    if (env === 'native') {
      return {
        text: '添加 ONERLAND 到手机桌面，进场没网也能秒查应援词',
        actionLabel: '立即添加',
        action: 'install'
      };
    }
    if (env === 'embedded') {
      return {
        text: '点右上角 `···` 选择「在浏览器中打开」，即可添加到主屏幕离线使用',
        actionLabel: '知道了',
        action: 'dismiss'
      };
    }
    return {
      text: '点浏览器工具栏「分享 ⍗」→「添加到主屏幕」，进场没网也能秒查应援词',
      actionLabel: '知道了',
      action: 'dismiss'
    };
  }

  function dismissBanner() {
    writeDismissed();
    if (!banner) return;
    banner.classList.add('is-hidden');
    window.setTimeout(() => { if (banner) banner.remove(); banner = null; }, 150);
  }

  async function triggerNativeInstall() {
    if (!deferredPrompt) return;
    const prompt = deferredPrompt;
    deferredPrompt = null;
    try {
      prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice && choice.outcome === 'accepted') dismissBanner();
    } catch (e) { /* user dismissed prompt */ }
  }

  function bindActions() {
    if (!banner) return;
    const action = banner.querySelector('[data-pwa-action]');
    const close = banner.querySelector('[data-pwa-close]');
    if (action) action.addEventListener('click', () => {
      const kind = action.dataset.pwaAction;
      if (kind === 'install') triggerNativeInstall();
      else if (kind === 'guide') { openPwaGuide(); dismissBanner(); }
      else dismissBanner();
    });
    if (close) close.addEventListener('click', dismissBanner);
  }

  function renderBanner(force) {
    if (!canAutoShow(force)) return;
    const copy = bannerCopy();
    if (banner) banner.remove();

    banner = document.createElement('div');
    banner.id = 'install-hint-bar';
    banner.className = 'install-hint-bar pwa-install-bar';
    banner.setAttribute('role', 'status');
    banner.innerHTML = `
      <span class="install-hint-text">${copy.text}</span>
      <span class="pwa-install-actions">
        <button type="button" class="pwa-install-action" data-pwa-action="${copy.action}">${copy.actionLabel}</button>
        <button type="button" class="pwa-install-action" data-pwa-action="guide">用法</button>
        ${copy.action === 'install' ? '<button type="button" class="install-hint-close" data-pwa-close aria-label="关闭安装引导">✕</button>' : ''}
      </span>`;
    const main = document.querySelector('main');
    if (main && main.parentNode) main.parentNode.insertBefore(banner, main);
    else document.body.appendChild(banner);
    bindActions();
    window.setTimeout(() => banner && banner.classList.add('is-visible'), 30);
  }

  function refreshBanner() {
    if (banner) renderBanner(true);
  }

  function showInstallTip() {
    clearDismissed();
    renderBanner(true);
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    refreshBanner();
  });

  function scheduleAutoShow() {
    window.setTimeout(() => renderBanner(false), 1200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleAutoShow);
  } else {
    scheduleAutoShow();
  }

  // 📲 装到桌面 / 快捷进入 说明弹窗
  function openPwaGuide() {
    const modal = document.getElementById('pwa-guide-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closePwaGuide() {
    const modal = document.getElementById('pwa-guide-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  window.openPwaGuide = openPwaGuide;
  window.closePwaGuide = closePwaGuide;
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closePwaGuide();
  });

  window.showInstallTip = showInstallTip;
  window.reopenInstallTipGuide = showInstallTip;
})();
