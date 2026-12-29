/* ================= 指南页 v2（2026-12-29 规格）· 管理员试用 =================
   - 访客不启用：window.openFeedbackModal 继续走原 feedback-ui.js 弹窗
   - 管理员试用：全屏页面式指南，复用封面墙同一套设计令牌
   - 内容：入门大卡（封面墙 / 演出 / 工具）、添加到桌面、IG 原图保存、
           工具版说明、观演准备清单、场馆安检交通、更新日志（默认折叠只显最新）、鸣谢 */
(function () {
  'use strict';

  const TRIAL_KEY = 'onerland_guide_v2_admin_trial_v1';
  let legacyOpenFeedbackModal = null;
  let legacyCloseFeedbackModal = null;

  const state = {
    open: false,
    accOpen: { desktop: true },
    creditsExpanded: false,
    ossExpanded: false,
    creditTimer: null
  };

  function gvAdminAllowed() {
    try {
      if (typeof homeV5AdminAllowed === 'function') return homeV5AdminAllowed();
      return Boolean(typeof AppState !== 'undefined' && AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified));
    } catch (e) { return false; }
  }

  function gvToolMode() {
    try { return typeof isToolMode === 'function' && isToolMode(); } catch (e) { return false; }
  }

  function gvTrialStored() {
    try { return localStorage.getItem(TRIAL_KEY); } catch (e) { return ''; }
  }

  function gvTrialEnabled() {
    if (!gvAdminAllowed()) return false;
    if (gvToolMode()) return false;
    return gvTrialStored() !== '0';
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function stripEmoji(raw) {
    try {
      return String(raw == null ? '' : raw)
        .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE0F}\u{FE0E}\u{200D}\u{20E3}]/gu, '')
        .replace(/([「『（(])\s+/g, '$1')
        .replace(/\s+([」』）)])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim();
    } catch (e) {
      return String(raw == null ? '' : raw).replace(/[^\u0000-\uFFFF]/g, '').trim();
    }
  }

  const ICONS = {
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z"/><path d="M8 20a3 3 0 0 1 0-6h11"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 3 3 3-3 5 5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
    tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z"/>',
    phone: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10 18.5h4"/><path d="M12 6v5M9.5 8.5h5"/>',
    heart: '<path d="M20.8 5.8a5.2 5.2 0 0 0-7.4 0L12 7.2l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21l8.8-7.8a5.2 5.2 0 0 0 0-7.4Z"/>',
    download: '<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5"/><path d="M4 19h16"/>',
    arrow: '<path d="m9 6 6 6-6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
    pin: '<path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>'
  };

  function icon(name) {
    return `<svg class="gv-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.book}</svg>`;
  }

  function toast(msg, type) {
    try {
      if (typeof window.showToast === 'function') window.showToast(msg, type || 'success');
    } catch (e) { /* ignore */ }
  }

  function latestRelease() {
    try {
      if (typeof RELEASE_NOTES !== 'undefined' && Array.isArray(RELEASE_NOTES) && RELEASE_NOTES.length) {
        return RELEASE_NOTES[0];
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function releaseDateParts(date) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
    if (!m) return { md: stripEmoji(date || ''), y: '' };
    return { md: `${m[2]}-${m[3]}`, y: m[1] };
  }

  function releaseHeadline(rel) {
    if (!rel) return '暂无更新日志';
    const d = releaseDateParts(rel.date);
    const tag = stripEmoji(rel.tag || '');
    const ver = rel.version ? `v${stripEmoji(rel.version)}` : '';
    return [rel.date || d.md, ver, tag].filter(Boolean).join(' · ');
  }

  function releaseBodyHtml() {
    const rel = latestRelease();
    if (!rel) {
      return '<p class="gv-p">暂时没有可查看的更新日志。</p>';
    }
    const d = releaseDateParts(rel.date);
    const tag = stripEmoji(rel.tag || '');
    const items = (Array.isArray(rel.items) ? rel.items : []).map(raw => {
      const plain = stripEmoji(raw);
      const colon = plain.indexOf('：');
      if (colon > 0) {
        return `<li><strong>${esc(plain.slice(0, colon + 1))}</strong>${esc(plain.slice(colon + 1))}</li>`;
      }
      return `<li>${esc(plain)}</li>`;
    }).join('');
    return `<div class="gv-release-card">
      <div class="gv-release-head">
        <span class="gv-release-date">${esc(d.md)}</span>
        <span class="gv-release-year">${esc(d.y)}</span>
        ${tag ? `<span class="gv-release-tag">${esc(tag)}</span>` : ''}
        ${rel.version ? `<span class="gv-release-ver">v${esc(stripEmoji(rel.version))}</span>` : ''}
      </div>
      <ul class="gv-release-list">${items || '<li>本次更新内容整理中。</li>'}</ul>
    </div>`;
  }

  function accordionHtml(item) {
    const open = state.accOpen[item.id] === true;
    return `<section class="gv-acc${open ? ' is-open' : ''}" data-gv-acc="${item.id}">
      <button type="button" class="gv-acc-head" aria-expanded="${open ? 'true' : 'false'}" aria-controls="gv-acc-body-${item.id}" onclick="window.gvToggleAcc('${item.id}')">
        <span class="gv-acc-ic">${icon(item.icon)}</span>
        <span class="gv-acc-copy">
          <span class="gv-acc-title">${esc(item.title)}</span>
          <span class="gv-acc-sub">${esc(item.sub)}</span>
        </span>
        <span class="gv-acc-chev">${icon('chevron')}</span>
      </button>
      <div class="gv-acc-body" id="gv-acc-body-${item.id}"${open ? '' : ' hidden'}>
        ${item.body}
      </div>
    </section>`;
  }

  function desktopBodyHtml() {
    return `
      <div class="gv-wechat-tip">
        <span class="gv-wechat-ic">${icon('external')}</span>
        <div class="gv-wechat-copy">
          <strong>微信里打开时</strong>
          <p>先点右上角「···」选择「在浏览器打开」，再按下面的步骤添加到主屏幕。</p>
        </div>
      </div>
      <div class="gv-iphone-entry">
        <div class="gv-iphone-head">
          <span class="gv-badge-dark">iPhone 第三方配置</span>
          <span class="gv-iphone-title">Scriptable 桌面面板</span>
        </div>
        <p class="gv-iphone-desc">下载 .scriptable 文件，用 Scriptable 导入，无需复制粘贴代码；桌面按钮可直达封面墙、演出、应援和工具。</p>
        <div class="gv-actions">
          <a class="gv-btn gv-btn-primary" href="./download/#iphone">查看配置步骤${icon('arrow')}</a>
          <a class="gv-btn" href="./download/onerland-widget.scriptable" download>${icon('download')}下载 .scriptable</a>
        </div>
      </div>
      <div class="gv-subblock">
        <p class="gv-subtitle">添加到主屏幕</p>
        <div class="gv-steps">
          <div class="gv-step">
            <span class="gv-step-num">1</span>
            <div class="gv-step-copy">
              <strong>iPhone / iPad</strong>
              <p>用 Safari 打开本站，点底部分享按钮，选择「添加到主屏幕」。</p>
            </div>
          </div>
          <div class="gv-step">
            <span class="gv-step-num">2</span>
            <div class="gv-step-copy">
              <strong>安卓</strong>
              <p>在浏览器菜单里选择「添加到主屏幕」；需要桌面小组件可安装安卓 APK，<a class="gv-inline-link" href="./download/#android">查看安卓安装步骤</a>。</p>
            </div>
          </div>
        </div>
      </div>`;
  }

  function igBodyHtml() {
    return `
      <p class="gv-p">封面墙里的 Instagram 存档支持保存原图，访客也可以直接保存。</p>
      <ol class="gv-ol">
        <li>打开封面墙，筛选 Instagram 或直接点开一条封面。</li>
        <li>在详情里左右切换轮播，底部按钮会显示「保存原图（第 N 张）」。</li>
        <li>点保存原图即可下载当前这张原始图片；多图逐张切换保存。</li>
      </ol>
      <div class="gv-actions">
        <button type="button" class="gv-btn gv-btn-primary" onclick="window.gvGo('daily')">${icon('image')}打开封面墙</button>
      </div>`;
  }

  function toolModeBodyHtml() {
    return `
      <p class="gv-p">纯工具版适合非粉朋友，隐藏粉丝内容，只保留「首页 / 工具 / 足迹」三栏，也可以直接把 <span class="gv-code">?mode=tools</span> 链接发给朋友。</p>
      <div class="gv-chip-row">
        <span class="gv-chip">抢票时钟</span>
        <span class="gv-chip">手速练习</span>
        <span class="gv-chip">竖屏拼图</span>
        <span class="gv-chip">九宫格切图</span>
        <span class="gv-chip">批量水印</span>
        <span class="gv-chip">隐私洗图</span>
        <span class="gv-chip">AA 结算</span>
        <span class="gv-chip">汇率换算</span>
        <span class="gv-chip">文案整理</span>
      </div>
      <div class="gv-actions">
        <button type="button" class="gv-btn gv-btn-primary" onclick="window.gvGo('tools')">${icon('tools')}打开工具页</button>
        <button type="button" class="gv-btn" onclick="window.gvCopyToolLink()">${icon('copy')}复制纯工具版链接</button>
      </div>`;
  }

  function checklistBodyHtml() {
    return `
      <p class="gv-p">出发前要带什么、现场要确认什么，打开观演准备清单逐项打勾，记录只保存在当前设备。</p>
      <div class="gv-actions">
        <button type="button" class="gv-btn gv-btn-primary" onclick="window.gvGo('checklist')">${icon('check')}打开观演准备清单</button>
      </div>`;
  }

  function venueBodyHtml() {
    return `
      <p class="gv-p">场馆怎么走、安检排哪边、进场要带什么，可以在每一场演出的「场馆与出行攻略」和「安检体验」里查看。</p>
      <ol class="gv-ol">
        <li>进入演出页，找到要去的场次。</li>
        <li>展开该场次，查看交通路线、入场须知与散场避堵。</li>
        <li>「安检体验」里能看到大家分享的安检速度与注意事项。</li>
      </ol>
      <div class="gv-actions">
        <button type="button" class="gv-btn gv-btn-primary" onclick="window.gvGo('shows')">${icon('calendar')}打开演出页</button>
      </div>`;
  }

  // 开源项目与素材署名：许可证明确要求保留版权 / 许可声明的项目集中列在这里。
  // 版权归原作者所有；完整许可文本可经项目链接查看。
  const OSS_CREDITS = [
    { name: 'WebMoniter', license: 'MIT', holder: 'Copyright (c) 2026 FengYu', use: 'B 站动态与小日常数据同步', url: 'https://github.com/666fy666/WebMoniter' },
    { name: 'Tailwind CSS', license: 'MIT', holder: 'Tailwind Labs', use: '站内页面样式工具', url: 'https://github.com/tailwindlabs/tailwindcss' },
    { name: 'lunar-javascript', version: '1.7.8', license: 'MIT', holder: 'Copyright (c) 2018 6tail', use: '农历与黄历数据', url: 'https://github.com/6tail/lunar-javascript' },
    { name: 'Outfit', version: '1.100', license: 'SIL OFL 1.1', holder: 'Copyright 2021 The Outfit Project Authors', use: '演出页字体', url: 'https://github.com/Outfitio/Outfit-Fonts' },
    { name: 'three.js', version: 'r186', license: 'MIT', holder: 'Copyright (c) 2010-2026 three.js authors', use: '圣诞树 3D 页', url: 'https://github.com/mrdoob/three.js' },
    { name: 'JSZip', version: '3.10.1', license: 'MIT', holder: 'Copyright (c) 2009-2016 Stuart Knightley', use: '文件打包下载', url: 'https://github.com/Stuk/jszip' },
    { name: 'pako', license: 'MIT', holder: 'Copyright (C) 2014-2017 Vitaly Puzrin and Andrei Tuputcyn', use: 'ZIP 压缩与解压（随 JSZip 内嵌）', url: 'https://github.com/nodeca/pako' },
    { name: 'heic2any', version: '0.0.4', license: 'MIT', holder: 'Alex Corvi', use: 'HEIC 图片解码', url: 'https://github.com/alexcorvi/heic2any' },
    { name: 'libheif', license: 'LGPL-3.0-or-later', holder: 'libheif authors', use: 'HEIC 解码内核（内嵌于 heic2any）', url: 'https://github.com/strukturag/libheif' },
    { name: 'exifr', version: '7.1.3', license: 'MIT', holder: 'Copyright (c) 2020 Mike Kovařík, Mutiny.cz', use: '读取照片拍摄时间', url: 'https://github.com/MikeKovarik/exifr' },
    { name: '@vladmandic/face-api', version: '1.7.15', license: 'MIT', holder: 'Copyright (c) Vladimir Mandic', use: '人脸检测', url: 'https://github.com/vladmandic/face-api' },
    { name: 'jsPDF', version: '2.5.2', license: 'MIT', holder: 'Copyright (c) 2010-2021 James Hall, yWorks GmbH', use: 'A4 排版与 PDF 导出', url: 'https://github.com/MrRio/jsPDF' },
    { name: 'gif.js', version: '0.2.0', license: 'MIT', holder: 'Johan Nordberg', use: 'GIF 动图导出', url: 'https://github.com/jnordberg/gif.js' },
    { name: 'qrcode-generator', version: '1.4.4', license: 'MIT', holder: 'Kazuhiko Arase', use: '二维码生成', url: 'https://github.com/kazuhikoarase/qrcode-generator' },
    { name: 'jsQR', version: '1.4.0', license: 'Apache-2.0', holder: 'jsQR contributors', use: '二维码识别', url: 'https://github.com/cozmo/jsQR' },
    { name: 'MediaPipe Selfie Segmentation', license: 'Apache-2.0', holder: 'Google LLC', use: '人像背景抠像', url: 'https://github.com/google-ai-edge/mediapipe' },
    { name: 'ffmpeg.wasm', version: '0.12.15', license: 'MIT', holder: 'Jerome Wu', use: '音视频处理接口', url: 'https://github.com/ffmpegwasm/ffmpeg.wasm' },
    { name: 'FFmpeg core', version: '0.12.10', license: 'GPL-2.0-or-later', holder: 'FFmpeg contributors / ffmpeg.wasm', use: '音视频转码内核（许可证与源码见仓库）', url: 'https://github.com/ffmpegwasm/ffmpeg.wasm' },
    { name: 'Tesseract.js', version: '5.1.1', license: 'Apache-2.0', holder: 'Tesseract.js contributors', use: '截图 OCR 识别', url: 'https://github.com/naptha/tesseract.js' },
    { name: 'Tesseract OCR & tessdata', license: 'Apache-2.0', holder: 'Tesseract OCR contributors', use: 'OCR 核心与中英文语言包', url: 'https://github.com/tesseract-ocr/tesseract' },
    { name: 'Mammoth.js', version: '1.8.0', license: 'BSD-2-Clause', holder: 'Copyright (c) 2013, Michael Williamson', use: 'Word 文档导入', url: 'https://github.com/mwilliamson/mammoth.js' },
    { name: 'PDF.js', version: '3.11.174', license: 'Apache-2.0', holder: 'Mozilla Foundation', use: 'PDF 文本解析', url: 'https://github.com/mozilla/pdf.js' },
    { name: 'ONNX Runtime Web', version: '1.22.0', license: 'MIT', holder: 'Microsoft Corporation', use: 'Focus 页本地模型运行', url: 'https://github.com/microsoft/onnxruntime' },
    { name: 'YOLO11 (Ultralytics)', license: 'AGPL-3.0', holder: 'Ultralytics', use: 'Focus 页人物检测', url: 'https://github.com/ultralytics/ultralytics' },
    { name: 'TensorFlow.js & COCO-SSD', license: 'Apache-2.0', holder: 'TensorFlow authors', use: 'Focus 页兼容检测', url: 'https://github.com/tensorflow/tfjs-models' },
    { name: 'We Wish You a Merry Christmas', license: 'CC BY 3.0', holder: 'Kevin MacLeod (incompetech.com)', use: '圣诞树页背景音乐', url: 'https://incompetech.com' },
    { name: 'Open-Meteo', license: 'CC BY 4.0', holder: 'Open-Meteo.com', use: '天气与地理编码数据', url: 'https://open-meteo.com/' },
    { name: 'ExchangeRate-API', license: '需署名', holder: 'ExchangeRate-API.com', use: '汇率参考数据（Rates By Exchange Rate API）', url: 'https://www.exchangerate-api.com/' },
    { name: 'DataV.GeoAtlas', license: '数据来源', holder: '阿里云 DataV · 高德开放平台', use: '中国省级地图边界数据', url: 'https://datav.aliyun.com/portal/school/atlas/area_selector' }
  ];

  function ossCreditsHtml() {
    return OSS_CREDITS.map(item => {
      const ver = item.version ? `<span class="gv-oss-ver">${esc(item.version)}</span>` : '';
      const sub = [item.holder || '', item.use || ''].filter(Boolean).join(' · ');
      return `<li class="gv-oss-item">
        <div class="gv-oss-row">
          <a class="gv-oss-name" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.name)}</a>${ver}
          <span class="gv-oss-license">${esc(item.license)}</span>
        </div>
        <div class="gv-oss-sub">${esc(sub)}</div>
      </li>`;
    }).join('');
  }

  function creditsSectionHtml() {
    const ossExpanded = state.ossExpanded === true;
    return `<section class="gv-credits" aria-label="鸣谢">
      <div class="gv-credits-head">
        <span class="gv-credits-ic">${icon('heart')}</span>
        <h3 class="gv-credits-title">鸣谢</h3>
        <span class="gv-credits-count" id="gv-credits-count"></span>
      </div>
      <p class="gv-credits-desc">谢谢每一位投喂物料、纠正信息、提出建议的朋友。开源项目、字体、音乐与数据来源同样一并致谢。</p>
      <div id="gv-credits-body">
        <span class="gv-credits-empty">正在整理鸣谢名单…</span>
      </div>
      <div class="gv-oss" aria-label="开源项目、素材与数据来源">
        <div class="gv-oss-head">
          <h4 class="gv-oss-title">开源项目、素材与数据来源</h4>
          <button type="button" class="gv-oss-toggle" aria-expanded="${ossExpanded ? 'true' : 'false'}" aria-controls="gv-oss-list" onclick="window.gvToggleOss()">${ossExpanded ? '收起' : `展开全部 ${OSS_CREDITS.length} 项`}${icon('chevron')}</button>
        </div>
        <p class="gv-oss-desc">以下项目的版权、许可与署名归原作者和提供方所有；许可证要求保留的声明集中列于此，完整文本见各项目链接。</p>
        <ul class="gv-oss-list${ossExpanded ? '' : ' is-collapsed'}" id="gv-oss-list">${ossCreditsHtml()}</ul>
      </div>
    </section>`;
  }

  function pageHtml() {
    const rel = latestRelease();
    const items = [
      {
        id: 'desktop',
        icon: 'phone',
        title: '添加到桌面',
        sub: 'iPhone / 安卓 · 微信内先用浏览器打开',
        body: desktopBodyHtml()
      },
      {
        id: 'ig',
        icon: 'image',
        title: 'IG 原图保存',
        sub: '封面墙详情里一键保存原始图片',
        body: igBodyHtml()
      },
      {
        id: 'tools',
        icon: 'tools',
        title: '工具版说明',
        sub: '?mode=tools 纯工具版，只留观演工具',
        body: toolModeBodyHtml()
      },
      {
        id: 'checklist',
        icon: 'check',
        title: '观演准备清单',
        sub: '出发前逐项打勾，记录保存在本机',
        body: checklistBodyHtml()
      },
      {
        id: 'venue',
        icon: 'pin',
        title: '场馆安检交通',
        sub: '交通、入场须知、安检体验与散场避堵',
        body: venueBodyHtml()
      },
      {
        id: 'release',
        icon: 'clock',
        title: '更新日志',
        sub: releaseHeadline(rel),
        body: releaseBodyHtml()
      }
    ];
    return `
      <header class="gv-head">
        <div class="gv-head-left">
          <div class="gv-eyebrow"><span class="gv-eyebrow-dot"></span>ONERLAND GUIDE</div>
          <h1 class="gv-head-title">指南</h1>
        </div>
        <div class="gv-head-right">
          <span class="gv-admin-pill">管理员试用</span>
          <button type="button" class="gv-close" aria-label="关闭指南" onclick="window.closeGuideV2()">${icon('close')}</button>
        </div>
      </header>
      <section class="gv-hero" aria-labelledby="gv-hero-title">
        <div class="gv-hero-bg" aria-hidden="true"></div>
        <div class="gv-hero-top">
          <span class="gv-hero-kicker">先看这里</span>
          <h2 class="gv-hero-title" id="gv-hero-title">三分钟认识 ONERLAND</h2>
          <p class="gv-hero-desc">非盈利粉丝档案与观演工具站。按三条线逛：看物料、查演出、用工具。</p>
        </div>
        <div class="gv-quick">
          <button type="button" class="gv-quick-card" onclick="window.gvGo('daily')">
            <span class="gv-quick-icon">${icon('image')}</span>
            <span class="gv-quick-copy">
              <span class="gv-quick-title">封面墙</span>
              <span class="gv-quick-desc">微博、小红书、抖音物料按平台归档，点开看原图与出处。</span>
            </span>
            <span class="gv-quick-arrow">${icon('arrow')}</span>
          </button>
          <button type="button" class="gv-quick-card" onclick="window.gvGo('shows')">
            <span class="gv-quick-icon">${icon('calendar')}</span>
            <span class="gv-quick-copy">
              <span class="gv-quick-title">演出</span>
              <span class="gv-quick-desc">下一场倒计时、开票提醒、场馆交通与安检体验。</span>
            </span>
            <span class="gv-quick-arrow">${icon('arrow')}</span>
          </button>
          <button type="button" class="gv-quick-card" onclick="window.gvGo('tools')">
            <span class="gv-quick-icon">${icon('tools')}</span>
            <span class="gv-quick-copy">
              <span class="gv-quick-title">工具</span>
              <span class="gv-quick-desc">抢票时钟、应援跟读、图鉴打勾、观演备忘等纯工具。</span>
            </span>
            <span class="gv-quick-arrow">${icon('arrow')}</span>
          </button>
        </div>
      </section>
      <section class="gv-group" aria-label="使用指南">
        <div class="gv-group-head">
          <h2 class="gv-group-title">上手与说明</h2>
          <span class="gv-group-line"></span>
        </div>
        <div class="gv-list">
          ${items.map(accordionHtml).join('')}
        </div>
      </section>
      ${creditsSectionHtml()}
    `;
  }

  function ensureModal() {
    let modal = document.getElementById('guide-v2-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'guide-v2-modal';
    modal.className = 'hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'ONERLAND 指南');
    modal.addEventListener('click', ev => {
      if (ev.target === modal) window.closeGuideV2();
    });
    document.body.appendChild(modal);
    return modal;
  }

  function openGuideV2() {
    if (!gvTrialEnabled()) return false;
    const modal = ensureModal();
    state.open = true;
    state.accOpen = { desktop: true };
    state.creditsExpanded = false;
    state.ossExpanded = false;
    modal.innerHTML = `<div class="gv-page">${pageHtml()}</div>`;
    modal.classList.remove('hidden');
    modal.scrollTop = 0;
    document.body.classList.add('guide-v2-open');
    renderCredits();
    loadCredits();
    try {
      const closeBtn = modal.querySelector('.gv-close');
      if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus({ preventScroll: true });
    } catch (e) { /* ignore */ }
    return true;
  }

  function closeGuideV2() {
    if (!state.open) return;
    state.open = false;
    const modal = document.getElementById('guide-v2-modal');
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('guide-v2-open');
    if (state.creditTimer) {
      clearInterval(state.creditTimer);
      state.creditTimer = null;
    }
  }

  window.gvToggleAcc = function (id) {
    const key = String(id || '');
    if (!key) return;
    const willOpen = state.accOpen[key] !== true;
    state.accOpen[key] = willOpen;
    const item = document.querySelector(`#guide-v2-modal [data-gv-acc="${key}"]`);
    if (!item) return;
    const head = item.querySelector('.gv-acc-head');
    const body = item.querySelector('.gv-acc-body');
    item.classList.toggle('is-open', willOpen);
    if (head) head.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (body) body.hidden = !willOpen;
  };

  function creditRows() {
    try {
      if (typeof contributorCreditsState !== 'undefined' && contributorCreditsState && Array.isArray(contributorCreditsState.rows)) {
        return contributorCreditsState.rows;
      }
    } catch (e) { /* ignore */ }
    return [];
  }

  function creditLoading() {
    try { return Boolean(typeof contributorCreditsState !== 'undefined' && contributorCreditsState && contributorCreditsState.loading); } catch (e) { return false; }
  }

  function creditError() {
    try { return Boolean(typeof contributorCreditsState !== 'undefined' && contributorCreditsState && contributorCreditsState.error); } catch (e) { return false; }
  }

  function renderCredits() {
    const box = document.getElementById('gv-credits-body');
    const countEl = document.getElementById('gv-credits-count');
    if (!box) return;
    const rows = creditRows().filter(item => item && String(item.nickname || '').trim());
    if (creditLoading() && !rows.length) {
      box.innerHTML = '<span class="gv-credits-empty">正在整理鸣谢名单…</span>';
      if (countEl) countEl.textContent = '整理中';
      return;
    }
    if (!rows.length) {
      box.innerHTML = `<span class="gv-credits-empty">${creditError() ? '鸣谢名单暂时没拉到，稍后再来看看。' : '虚位以待，欢迎投喂物料或反馈建议共建 ONERLAND。'}</span>`;
      if (countEl) countEl.textContent = creditError() ? '稍后再来' : '待点亮';
      return;
    }
    const badges = rows.map(item => {
      const nickname = String(item.nickname || '').trim();
      const count = Math.max(0, Number(item.contrib_count || 0) || 0);
      const times = count > 1 ? `<span class="gv-credits-times"> · ${count} 次</span>` : '';
      return `<span class="gv-credits-badge">${esc(nickname)}${times}</span>`;
    }).join('');
    const expanded = state.creditsExpanded === true;
    box.innerHTML = `<div class="gv-credits-list${expanded ? '' : ' is-collapsed'}">${badges}</div>
      <button type="button" class="gv-credits-more hidden" aria-expanded="${expanded ? 'true' : 'false'}" onclick="window.gvToggleCredits()">${expanded ? '收起' : `展开全部 ${rows.length} 位`}${icon('chevron')}</button>`;
    if (countEl) countEl.textContent = `已收录 ${rows.length} 位`;
    const list = box.querySelector('.gv-credits-list');
    const more = box.querySelector('.gv-credits-more');
    if (list && more) {
      const canCollapse = list.scrollHeight > 60;
      more.classList.toggle('hidden', !canCollapse);
      if (!canCollapse && state.creditsExpanded) {
        state.creditsExpanded = false;
        list.classList.add('is-collapsed');
        more.setAttribute('aria-expanded', 'false');
      }
    }
  }

  window.gvToggleCredits = function () {
    state.creditsExpanded = !state.creditsExpanded;
    renderCredits();
  };

  window.gvToggleOss = function () {
    state.ossExpanded = !state.ossExpanded;
    const list = document.getElementById('gv-oss-list');
    const btn = document.querySelector('#guide-v2-modal .gv-oss-toggle');
    if (!list || !btn) return;
    list.classList.toggle('is-collapsed', !state.ossExpanded);
    btn.setAttribute('aria-expanded', state.ossExpanded ? 'true' : 'false');
    btn.innerHTML = `${state.ossExpanded ? '收起' : `展开全部 ${OSS_CREDITS.length} 项`}${icon('chevron')}`;
  };

  function loadCredits() {
    if (state.creditTimer) {
      clearInterval(state.creditTimer);
      state.creditTimer = null;
    }
    try {
      if (typeof loadContributorCredits === 'function') loadContributorCredits();
    } catch (e) { /* ignore */ }
    let tries = 0;
    state.creditTimer = setInterval(() => {
      if (!state.open) {
        clearInterval(state.creditTimer);
        state.creditTimer = null;
        return;
      }
      tries += 1;
      renderCredits();
      const rows = creditRows();
      const loading = creditLoading();
      if ((!loading && (rows.length || creditError())) || tries > 16) {
        clearInterval(state.creditTimer);
        state.creditTimer = null;
      }
    }, 450);
  }

  function fallbackCopy(text, done, fail) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) done(); else fail();
    } catch (e) { fail(); }
  }

  window.gvCopyToolLink = function () {
    const url = 'https://onerland.com/?mode=tools';
    const done = () => toast('已复制纯工具版链接');
    const fail = () => toast('复制失败，请手动复制链接', 'error');
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(url).then(done).catch(() => fallbackCopy(url, done, fail));
        return;
      }
    } catch (e) { /* ignore */ }
    fallbackCopy(url, done, fail);
  };

  window.gvGo = function (target) {
    const key = String(target || '');
    const run = fn => {
      window.closeGuideV2();
      setTimeout(fn, 60);
    };
    if (key === 'daily') {
      return run(() => {
        if (typeof switchMainTab === 'function') switchMainTab('daily');
        try { if (typeof setDailySubTab === 'function') setDailySubTab('archive'); } catch (e) { /* ignore */ }
      });
    }
    if (key === 'shows') {
      return run(() => {
        if (typeof switchMainTab === 'function') switchMainTab('shows');
      });
    }
    if (key === 'tools') {
      return run(() => {
        try {
          if (typeof applyToolMode === 'function') {
            applyToolMode(true, { silent: true });
            if (typeof switchMainTab === 'function') switchMainTab('tools');
            return;
          }
        } catch (e) { /* ignore */ }
        location.href = './?mode=tools';
      });
    }
    if (key === 'checklist') {
      return run(() => {
        if (typeof openCollectionModal === 'function') openCollectionModal('checklist');
        else if (typeof switchMainTab === 'function') switchMainTab('home');
      });
    }
  };

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (document.body.classList.contains('pt-modal-open')) return;
    const modal = document.getElementById('guide-v2-modal');
    if (modal && !modal.classList.contains('hidden')) {
      event.preventDefault();
      window.closeGuideV2();
    }
  });

  legacyOpenFeedbackModal = window.openFeedbackModal || null;
  legacyCloseFeedbackModal = window.closeFeedbackModal || null;
  window.openFeedbackModal = function () {
    if (gvTrialEnabled()) {
      if (openGuideV2()) return;
    }
    if (typeof legacyOpenFeedbackModal === 'function') {
      return legacyOpenFeedbackModal.apply(this, arguments);
    }
  };
  window.closeFeedbackModal = function () {
    const modal = document.getElementById('guide-v2-modal');
    if (modal && !modal.classList.contains('hidden')) {
      window.closeGuideV2();
      return;
    }
    if (typeof legacyCloseFeedbackModal === 'function') {
      return legacyCloseFeedbackModal.apply(this, arguments);
    }
  };

  window.GUIDE_V2_TRIAL_KEY = TRIAL_KEY;
  window.isGuideV2TrialEnabled = gvTrialEnabled;
  window.openGuideV2 = function () {
    if (!gvTrialEnabled()) return false;
    return openGuideV2();
  };
  window.closeGuideV2 = closeGuideV2;
})();