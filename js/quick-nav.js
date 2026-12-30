// ================= ?go= 直达 =================
// 用途：PWA 在 iOS 上拿不到系统长按菜单，这里用页面自带的入口补齐；
// 同时支持 onerland.com/?go=daily 这类链接从通知、快捷指令、二维码直达。
// 条目支持三种落点：切 tab（tab）、切 tab 后滚动到某元素（scroll）、切 tab 后打开弹窗（fn）。
(function () {
  const MAP = {
    countdown: { tab: 'shows', label: '抢票倒计时', scroll: 'shows-countdown-card' },
    shows: { tab: 'shows', label: '演出' },
    chant: { tab: 'chant', label: '应援宝典', fn: 'openChantDictModal' },
    daily: { tab: 'daily', label: '物料合集' },
    footprint: { tab: 'footprint', label: '我的足迹' },
    home: { tab: 'home', label: '首页' },
    almanac: { tab: 'home', label: '今日黄历与签运', fn: 'openAlmanacModal', arg: 'almanac' },
    brand: { tab: 'home', label: '商务档案', fn: 'openBrandModal' },
    anniversary: { tab: 'home', label: '纪念日', scroll: 'home-anniversary-box' },
    ticket: { tab: 'footprint', label: '纪念票根', scroll: 'ticket-generator-card' },
    setlist: { tab: 'footprint', label: '演出歌单库', fn: 'openSetlistLibrary' }
  };

  function scrollToId(id) {
    const el = document.getElementById(id);
    if (!el) return;
    try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { window.scrollTo(0, 0); }
  }

  const SECTION = { home: 'view-home-page', shows: 'view-shows-page', footprint: 'view-footprint-page', chant: 'view-chant-page', daily: 'view-daily-page' };

  function land(conf) {
    if (conf.scroll) scrollToId(conf.scroll);
    else if (!conf.fn) window.scrollTo({ top: 0, behavior: 'auto' });
    if (conf.fn && typeof window[conf.fn] === 'function') {
      try { window[conf.fn](conf.arg); } catch (e) {}
    }
    document.documentElement.classList.add('go-ready');
  }

  function goFeature(feature) {
    const conf = MAP[feature] || MAP.home;
    try {
      const url = new URL(location.href);
      if (feature === 'home' || !MAP[feature]) url.searchParams.delete('go');
      else url.searchParams.set('go', feature);
      history.replaceState(null, '', url.toString());
    } catch (e) {}
    // 不等待：一旦 switchMainTab 可用就立刻切换，逐帧重试（一帧 ≈ 16ms）
    (function run(tries) {
      if (typeof window.switchMainTab === 'function') {
        window.switchMainTab(conf.tab);
        land(conf);
        return;
      }
      if (tries < 60) requestAnimationFrame(() => run(tries + 1));
    })(0);
    // 校正：首屏异步渲染可能把页面重置回首页，只补切页，不重复开弹窗
    [300, 800].forEach(ms => setTimeout(() => {
      const sec = document.getElementById(SECTION[conf.tab]);
      if (sec && sec.classList.contains('hidden') && typeof window.switchMainTab === 'function') {
        window.switchMainTab(conf.tab);
        if (conf.scroll) scrollToId(conf.scroll);
      }
    }, ms));
  }
  window.goFeature = goFeature;
  window.ONERLAND_GO_FEATURES = Object.keys(MAP);

  function handleEntry() {
    let feature = '';
    try { feature = new URLSearchParams(location.search).get('go') || ''; } catch (e) {}
    if (!feature) feature = (location.hash || '').replace(/^#\/?/, '');
    if (feature && MAP[feature]) {
      goFeature(feature);
    }
  }

  document.addEventListener('DOMContentLoaded', handleEntry);
  window.addEventListener('hashchange', handleEntry);
})();
