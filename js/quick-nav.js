// ================= ?go= 直达 =================
// 用途：PWA 在 iOS 上拿不到系统长按菜单，这里用页面自带的入口补齐；
// 同时支持 onerland.com/?go=daily 这类链接从通知、快捷指令、二维码直达。
// 条目支持三种落点：切 tab（tab）、切 tab 后滚动到某元素（scroll）、切 tab 后打开弹窗（fn）。
(function () {
  const MAP = {
    countdown: { tab: 'shows', label: '抢票倒计时', scroll: 'shows-countdown-card' },
    shows: { tab: 'shows', label: '演出' },
    chant: { tab: 'chant', label: '应援宝典', fn: 'openChantDictModal' },
    daily: { tab: 'daily', label: '物料墙' },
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

  function goFeature(feature) {
    const conf = MAP[feature] || MAP.home;
    if (typeof window.switchMainTab === 'function') window.switchMainTab(conf.tab);
    try {
      const url = new URL(location.href);
      if (feature === 'home' || !MAP[feature]) url.searchParams.delete('go');
      else url.searchParams.set('go', feature);
      history.replaceState(null, '', url.toString());
    } catch (e) {}
    // 页面切换 / 渲染有约 260ms 的异步，落点动作延后执行
    window.setTimeout(() => {
      if (conf.scroll) scrollToId(conf.scroll);
      else if (!conf.fn) window.scrollTo({ top: 0, behavior: 'smooth' });
      if (conf.fn && typeof window[conf.fn] === 'function') {
        try { window[conf.fn](conf.arg); } catch (e) {}
      }
    }, 320);
  }
  window.goFeature = goFeature;
  window.ONERLAND_GO_FEATURES = Object.keys(MAP);

  function handleEntry() {
    let feature = '';
    try { feature = new URLSearchParams(location.search).get('go') || ''; } catch (e) {}
    if (!feature) feature = (location.hash || '').replace(/^#\/?/, '');
    if (feature && MAP[feature]) {
      // 等本地快照 / 渲染跑完再切，避免被首屏渲染重置回首页
      window.setTimeout(() => goFeature(feature), 260);
    }
  }

  document.addEventListener('DOMContentLoaded', handleEntry);
  window.addEventListener('hashchange', handleEntry);
})();
