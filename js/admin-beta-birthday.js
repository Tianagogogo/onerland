/* ONERLAND 管理员试用 · 1 生日纪念日倒计时（Asia/Shanghai，公开资料标注来源） */
(function () {
  'use strict';
  const EVENTS = [
    { id: 'yue', type: 'birthday', name: '岳岳', full: '岳明辉', date: '1992-07-11', year: 1992, source: '微信百科「岳岳」', url: 'https://baike.weixin.qq.com/v166672187.htm?baike_inner=chain' },
    { id: 'yang', type: 'birthday', name: '木子洋', full: '李振洋', date: '1994-04-21', year: 1994, source: 'QQ音乐「ONER木子洋」', url: 'http://y.qq.com/n/ryqq_v2/singer/003BWlyV3aUKJw/album' },
    { id: 'ling', type: 'birthday', name: '灵超', full: '李英超', date: '2001-01-09', year: 2001, source: 'QQ音乐「ONER灵超」', url: 'http://y.qq.com/n/ryqq_v2/singer/001WXSUt2EttMB' },
    { id: 'group', type: 'anniversary', name: '成团纪念日', full: 'ONER 成团', date: '2018-04-16', year: 2018, source: '新浪娱乐 2018-08-30 报道', url: 'https://news.sina.com.cn/c/2018-08-30/doc-ihinpmnq2762324.shtml' },
    { id: 'debut', type: 'anniversary', name: '出道纪念日', full: 'ONER 出道', date: '2018-08-30', year: 2018, source: '人民网 2018-08-31 报道', url: 'http://ent.people.com.cn/n1/2018/0831/c1012-30264709.html' }
  ];

  function shanghaiToday(now) {
    const d = now ? new Date(now) : new Date();
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const get = t => Number((parts.find(p => p.type === t) || {}).value || 0);
    return { y: get('year'), m: get('month'), d: get('day') };
  }
  function nextOccurrence(ev, now) {
    const td = shanghaiToday(now);
    const [, m, d] = ev.date.split('-').map(Number);
    const todayUtc = Date.UTC(td.y, td.m - 1, td.d);
    let y = td.y;
    let t = Date.UTC(y, m - 1, d);
    if (t < todayUtc) { y += 1; t = Date.UTC(y, m - 1, d); }
    const days = Math.round((t - todayUtc) / 86400000);
    return { days, targetYear: y, targetDate: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, isToday: days === 0, age: y - ev.year };
  }
  function statusText(ev, o) {
    if (o.isToday) return ev.type === 'birthday' ? `今天生日 · ${o.age} 岁` : `今天 · ${o.age} 周年`;
    return `还有 ${o.days} 天 · ${ev.type === 'birthday' ? `${o.age} 岁` : `${o.age} 周年`}`;
  }
  function rowsHtml(esc, now) {
    return EVENTS.map(ev => {
      const o = nextOccurrence(ev, now);
      return `<article class="ab-bday-item${o.isToday ? ' is-today' : ''}">
        <div class="ab-bday-top"><strong>${esc(ev.name)}</strong><span class="ab-bday-date">${esc(o.targetDate.slice(5).replace('-', ' 月 ') + ' 日')}</span></div>
        <div class="ab-bday-days"><b>${o.days === 0 ? '今天' : o.days}</b>${o.days === 0 ? '' : '<small>天</small>'}</div>
        <div class="ab-bday-meta">${esc(statusText(ev, o))} · ${esc(ev.full)}</div>
        <div class="ab-bday-src">来源：<a href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer">${esc(ev.source)}</a></div>
      </article>`;
    }).join('');
  }
  function renderHomeCard() {
    let host = document.getElementById('admin-beta-birthday-card');
    if (!window.AdminBeta || !AdminBeta.isAllowed()) {
      if (host) host.remove();
      return;
    }
    const anchor = document.getElementById('home-anniversary-box');
    const parent = anchor && anchor.parentElement;
    if (!parent) return;
    if (!host) {
      host = document.createElement('section');
      host.id = 'admin-beta-birthday-card';
      host.className = 'ab-bday-card chronicle-card';
      host.setAttribute('aria-label', 'ONER 生日纪念日倒计时（管理员试用）');
      anchor.insertAdjacentElement('afterend', host);
    }
    const esc = AdminBeta.esc;
    host.innerHTML = `<div class="ab-sec-head"><div><h2>🎂 生日与纪念日倒计时</h2><p>按北京时间（Asia/Shanghai）计算 · 日期来自公开资料，管理员试用</p></div><button type="button" class="tour-action-btn tour-action-btn--mini" onclick="AdminBeta.open('birthday')">详情 ›</button></div>
      <div class="ab-bday-grid">${rowsHtml(esc, Date.now())}</div>`;
  }
  function renderPanel(body, h) {
    body.innerHTML = `<div class="ab-panel">
      <p class="ab-note">统一按北京时间零点计算；当天显示「今天」。生日与成团 / 出道日期均取自公开资料，卡片下方保留来源链接。</p>
      <div class="ab-bday-grid">${rowsHtml(h.esc, Date.now())}</div>
    </div>`;
  }

  if (window.AdminBeta) {
    AdminBeta.register({ id: 'birthday', label: '🎂 生日倒计时', render: renderPanel });
    document.addEventListener('admin-beta-change', renderHomeCard);
    document.addEventListener('DOMContentLoaded', renderHomeCard);
    if (document.readyState !== 'loading') setTimeout(renderHomeCard, 0);
    setInterval(() => {
      if (window.AdminBeta && AdminBeta.isAllowed()) renderHomeCard();
    }, 60000);
  }
})();