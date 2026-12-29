/* ================= 📱 手持弹幕：全屏横屏 LED 灯牌 =================
 * 入口：应援宝典顶部「📱 手持弹幕」+ 每句应援口号右侧「📲 弹幕」
 * 特点：不依赖系统横屏旋转，CSS 90deg 强制横屏铺满；黑底高亮发光描边
 * 配色：ONER 团色 + 三位成员专属应援色（复用 js/store.js），另加「🎨 自定义」字色 / 底色取色器
 * 记忆：自定义文字、颜色、字号、速度自动存入 localStorage
 */

const LED_BANNER_TEXT_MAX = 80;
const LED_BANNER_STORE_KEY = 'onerland_led_banner_v1';
const LED_BANNER_DEFAULT_BG = '#04050A';

// 速度档位：慢 / 中 / 快 / 静止（px/s，最终按屏幕短边微调）
const LED_BANNER_SPEEDS = {
  slow: { label: '慢', px: 92 },
  mid: { label: '中', px: 176 },
  fast: { label: '快', px: 310 },
  static: { label: '静止', px: 0 }
};

// 字号档位：相对屏幕短边（也就是灯牌高度）的比例
const LED_BANNER_SIZES = {
  sm: { label: '小', factor: 0.26 },
  md: { label: '中', factor: 0.36 },
  lg: { label: '大', factor: 0.46 },
  xl: { label: '超大', factor: 0.58 }
};

// 4 个 ONER 专属预设 + 末尾「🎨 自定义」，不加黑白极简等其它配色
const LED_BANNER_PRESETS = [
  { key: 'oner', label: 'ONER 团色', color: '#C8102E' },
  { key: 'yueyue', label: '岳岳', member: '岳岳' },
  { key: 'muziyang', label: '木子洋', member: '木子洋' },
  { key: 'lingchao', label: '灵超', member: '灵超' },
  { key: 'custom', label: '🎨 自定义', custom: true }
];

const LED_BANNER_CHIPS = ['ONER', '岳岳', '木子洋', '灵超', '看这里', '辛苦啦'];

// 🧰 纯工具模式：中性配色，不含任何粉丝预设
const LED_BANNER_TOOL_PRESETS = [
  { key: 'tool-white', label: '经典白', color: '#FFFFFF' },
  { key: 'tool-gold', label: '暖金', color: '#F5C542' },
  { key: 'tool-ice', label: '冰蓝', color: '#7DD3FC' },
  { key: 'tool-pink', label: '玫红', color: '#FB7185' },
  { key: 'custom', label: '🎨 自定义', custom: true }
];

function ledBannerIsToolMode() {
  return document.body.classList.contains('tool-mode');
}

function ledBannerActivePresets() {
  return ledBannerIsToolMode() ? LED_BANNER_TOOL_PRESETS : LED_BANNER_PRESETS;
}

const ledBannerState = {
  open: false,
  text: 'ONER',
  preset: 'oner',
  speed: 'mid',
  size: 'lg',
  matrix: false,
  custom: { text: '#FF4D6D', bg: LED_BANNER_DEFAULT_BG },
  prevOverflow: ''
};

let ledBannerEls = null;
let ledBannerRaf = 0;
let ledBannerOffset = 0;
let ledBannerLastFrame = 0;
let ledBannerCloseTimer = 0;
let ledBannerHintTimer = 0;
let ledBannerWakeLock = null;
let ledBannerResizeRaf = 0;

// 复用 js/store.js 里已定义的成员应援色，取不到时才用兜底色
function ledBannerMemberColor(name) {
  try {
    if (typeof getMemberHex === 'function') {
      const hex = getMemberHex(name);
      if (hex) return hex;
    }
  } catch (e) { /* ignore */ }
  if (window.ARTIST_COLORS && window.ARTIST_COLORS[name] && window.ARTIST_COLORS[name].hex) {
    return window.ARTIST_COLORS[name].hex;
  }
  return { '岳岳': '#9C73EF', '木子洋': '#F90092', '灵超': '#32B5E1' }[name] || '#C8102E';
}

function ledBannerHexToRgba(hex, alpha) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!match) return `rgba(200,16,46,${alpha})`;
  const num = parseInt(match[1], 16);
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
}

function ledBannerPresetColor(preset) {
  if (!preset) return '#C8102E';
  if (preset.custom) return ledBannerState.custom.text;
  return preset.member ? ledBannerMemberColor(preset.member) : preset.color;
}

// 预设按钮上的小色点：自定义用「字色 / 底色」斜切双色，直观看得出当前搭配
function ledBannerPresetDot(preset) {
  if (!preset || !preset.custom) return ledBannerPresetColor(preset);
  const custom = ledBannerState.custom;
  return `linear-gradient(135deg, ${custom.text} 0 50%, ${custom.bg} 50% 100%)`;
}

// 浅色底时把描边压暗，避免白描边糊成一片
function ledBannerIsLight(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!match) return false;
  const num = parseInt(match[1], 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.62;
}

function ledBannerPresetByKey(key) {
  const list = ledBannerActivePresets();
  return list.find(item => item.key === key) || list[0];
}

// ===== 本地记忆：文字 / 颜色 / 字号 / 速度 =====
function ledBannerSavePrefs() {
  try {
    localStorage.setItem(LED_BANNER_STORE_KEY, JSON.stringify({
      text: ledBannerState.text,
      preset: ledBannerState.preset,
      speed: ledBannerState.speed,
      size: ledBannerState.size,
      matrix: ledBannerState.matrix,
      custom: ledBannerState.custom
    }));
  } catch (e) { /* 隐私模式 / 存储已满：静默降级 */ }
}

function ledBannerLoadPrefs() {
  try {
    const raw = localStorage.getItem(LED_BANNER_STORE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw) || {};
    if (typeof data.text === 'string' && data.text.trim()) {
      ledBannerState.text = data.text.slice(0, LED_BANNER_TEXT_MAX);
    }
    if (ledBannerActivePresets().some(item => item.key === data.preset)) ledBannerState.preset = data.preset;
    if (LED_BANNER_SPEEDS[data.speed]) ledBannerState.speed = data.speed;
    if (LED_BANNER_SIZES[data.size]) ledBannerState.size = data.size;
    ledBannerState.matrix = !!data.matrix;
    if (data.custom && typeof data.custom === 'object') {
      if (/^#[0-9a-f]{6}$/i.test(String(data.custom.text || ''))) ledBannerState.custom.text = data.custom.text;
      if (/^#[0-9a-f]{6}$/i.test(String(data.custom.bg || ''))) ledBannerState.custom.bg = data.custom.bg;
    }
  } catch (e) { /* ignore */ }
  if (ledBannerIsToolMode()) {
    const fanTexts = ['ONER', '岳岳', '木子洋', '灵超'];
    if (!ledBannerState.text || fanTexts.includes(ledBannerState.text)) ledBannerState.text = '加油';
    if (!LED_BANNER_TOOL_PRESETS.some(item => item.key === ledBannerState.preset)) ledBannerState.preset = 'tool-white';
  }
}

function ensureLedBanner() {
  if (ledBannerEls && document.body.contains(ledBannerEls.overlay)) return ledBannerEls;

  const overlay = document.createElement('div');
  overlay.id = 'led-banner-overlay';
  overlay.dataset.ledMode = ledBannerIsToolMode() ? 'tools' : 'full';
  overlay.className = 'led-banner-overlay is-landscape';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `
    <div class="led-banner-stage" id="led-banner-stage">
      <div class="led-banner-viewport" id="led-banner-viewport">
        <div class="led-banner-track" id="led-banner-track">
          <span class="led-banner-text" id="led-banner-text">${ledBannerIsToolMode() ? '加油' : 'ONER'}</span>
        </div>
      </div>
      <div class="led-banner-matrix" aria-hidden="true"></div>
      <div class="led-banner-hint" id="led-banner-hint">👆 轻点屏幕唤出控制面板</div>
      <div class="led-banner-controls" id="led-banner-controls" role="dialog" aria-label="手持弹幕控制面板">
        <div class="led-panel-head">
          <span class="led-panel-title">📱 手持弹幕</span>
          <button type="button" class="led-panel-exit" onclick="closeLedBanner()">✕ 退出灯牌</button>
        </div>
        <input id="led-banner-input" class="led-text-input" type="text" maxlength="${LED_BANNER_TEXT_MAX}"
          autocomplete="off" placeholder="${ledBannerIsToolMode() ? '输入你想展示的文字…' : '输入想举的应援文字…'}" oninput="ledBannerSetText(this.value)" />
        <div class="led-chip-row">
          ${ledBannerIsToolMode() ? '' : LED_BANNER_CHIPS.map(word => `<button type="button" class="led-chip" data-led-chip="${word}" onclick="ledBannerApplyChip('${word}')">${word}</button>`).join('')}
        </div>
        <div class="led-row">
          <span class="led-row-label">${ledBannerIsToolMode() ? '配色' : '应援色'}</span>
          <div class="led-preset-list">
            ${ledBannerActivePresets().map(preset => `<button type="button" class="led-preset" data-led-preset="${preset.key}"
              style="--dot:${ledBannerPresetDot(preset)}"
              onclick="ledBannerSetPreset('${preset.key}')"><span class="led-preset-dot"></span>${preset.label}</button>`).join('')}
          </div>
        </div>
        <div class="led-row">
          <span class="led-row-label">自定义</span>
          <div class="led-color-fields">
            <label class="led-color-field" title="自定义字体色（霓虹发光色）">
              <input type="color" id="led-banner-color-text" value="${ledBannerState.custom.text}"
                oninput="ledBannerSetCustomColor('text', this.value)" />
              <span>字色</span>
            </label>
            <label class="led-color-field" title="自定义背景底色">
              <input type="color" id="led-banner-color-bg" value="${ledBannerState.custom.bg}"
                oninput="ledBannerSetCustomColor('bg', this.value)" />
              <span>底色</span>
            </label>
          </div>
        </div>
        <div class="led-row">
          <span class="led-row-label">速度</span>
          <div class="led-seg" data-led-group="speed">
            ${Object.keys(LED_BANNER_SPEEDS).map(key => `<button type="button" class="led-seg-btn" data-led-speed="${key}" onclick="ledBannerSetSpeed('${key}')">${LED_BANNER_SPEEDS[key].label}</button>`).join('')}
          </div>
        </div>
        <div class="led-row">
          <span class="led-row-label">字号</span>
          <div class="led-seg" data-led-group="size">
            ${Object.keys(LED_BANNER_SIZES).map(key => `<button type="button" class="led-seg-btn" data-led-size="${key}" onclick="ledBannerSetSize('${key}')">${LED_BANNER_SIZES[key].label}</button>`).join('')}
          </div>
        </div>
        <div class="led-row">
          <span class="led-row-label">质感</span>
          <button type="button" class="led-toggle" id="led-banner-matrix-toggle" onclick="ledBannerToggleMatrix()">
            <span class="led-toggle-dot"></span>LED 点阵纹理
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  ledBannerEls = {
    overlay,
    stage: overlay.querySelector('#led-banner-stage'),
    viewport: overlay.querySelector('#led-banner-viewport'),
    track: overlay.querySelector('#led-banner-track'),
    text: overlay.querySelector('#led-banner-text'),
    hint: overlay.querySelector('#led-banner-hint'),
    controls: overlay.querySelector('#led-banner-controls'),
    input: overlay.querySelector('#led-banner-input'),
    colorText: overlay.querySelector('#led-banner-color-text'),
    colorBg: overlay.querySelector('#led-banner-color-bg'),
    matrixToggle: overlay.querySelector('#led-banner-matrix-toggle')
  };

  // 点屏幕任意位置弹出 / 收起控制面板；面板内部点击不触发
  overlay.addEventListener('click', ev => {
    if (ledBannerEls.controls.contains(ev.target)) return;
    ledBannerToggleControls();
  });

  // 键盘弹出时 iOS 会压缩视口，失焦后重新量一次
  ledBannerEls.input.addEventListener('blur', () => {
    setTimeout(() => ledBannerApplyLayout(), 240);
  });

  window.addEventListener('resize', ledBannerScheduleLayout);
  window.addEventListener('orientationchange', ledBannerScheduleLayout);
  document.addEventListener('keydown', ev => {
    if (!ledBannerState.open) return;
    if (ev.key === 'Escape' || ev.key === 'Esc') closeLedBanner();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ledBannerState.open) ledBannerRequestWakeLock();
  });

  return ledBannerEls;
}

// ===== 布局：不依赖系统横屏，竖屏时整块舞台旋转 90deg 沿长边铺满 =====
function ledBannerScheduleLayout() {
  if (!ledBannerState.open) return;
  if (ledBannerEls && document.activeElement === ledBannerEls.input) return;
  if (ledBannerResizeRaf) cancelAnimationFrame(ledBannerResizeRaf);
  ledBannerResizeRaf = requestAnimationFrame(() => {
    ledBannerResizeRaf = 0;
    ledBannerApplyLayout();
  });
}

function ledBannerApplyLayout() {
  if (!ledBannerState.open || !ledBannerEls) return;
  const { overlay, stage } = ledBannerEls;
  // 用遮罩自身的盒子量尺寸最贴近真实可视区，取不到再退回窗口尺寸
  const vw = overlay.clientWidth || window.innerWidth || document.documentElement.clientWidth || 360;
  const vh = overlay.clientHeight || window.innerHeight || document.documentElement.clientHeight || 640;
  const portrait = vh > vw;
  overlay.classList.toggle('is-portrait', portrait);
  overlay.classList.toggle('is-landscape', !portrait);
  stage.style.width = `${portrait ? vh : vw}px`;
  stage.style.height = `${portrait ? vw : vh}px`;
  ledBannerApplyFont();
  ledBannerRestartScroll();
}

function ledBannerFontPx() {
  const shortEdge = (ledBannerEls && ledBannerEls.stage.clientHeight) || window.innerWidth || 360;
  const factor = (LED_BANNER_SIZES[ledBannerState.size] || LED_BANNER_SIZES.lg).factor;
  return Math.max(18, Math.round(shortEdge * factor));
}

function ledBannerApplyFont() {
  if (!ledBannerEls) return;
  const { text, viewport } = ledBannerEls;
  const base = ledBannerFontPx();
  text.style.fontSize = `${base}px`;
  // 静止大字牌：单行放不下时等比缩小，保证整句完整居中
  if (ledBannerState.speed === 'static') {
    const maxWidth = (viewport.clientWidth || window.innerWidth) * 0.94;
    const textWidth = text.offsetWidth || 0;
    if (textWidth > maxWidth && maxWidth > 0) {
      text.style.fontSize = `${Math.max(14, Math.floor(base * maxWidth / textWidth))}px`;
    }
  }
}

// ===== 跑马灯：rAF 逐帧位移，速度按屏幕短边微调 =====
function ledBannerSpeedPx() {
  const preset = LED_BANNER_SPEEDS[ledBannerState.speed] || LED_BANNER_SPEEDS.mid;
  if (!preset.px) return 0;
  const shortEdge = (ledBannerEls && ledBannerEls.stage.clientHeight) || 360;
  const scale = Math.min(1.5, Math.max(0.78, shortEdge / 320));
  return preset.px * scale;
}

function ledBannerRestartScroll() {
  if (ledBannerRaf) {
    cancelAnimationFrame(ledBannerRaf);
    ledBannerRaf = 0;
  }
  if (!ledBannerEls) return;
  ledBannerLastFrame = 0;
  const scrolling = ledBannerState.open && ledBannerState.speed !== 'static';
  ledBannerEls.overlay.classList.toggle('is-scroll', scrolling);
  if (!scrolling) {
    ledBannerEls.track.style.transform = 'translate3d(0,0,0)';
    return;
  }
  ledBannerOffset = ledBannerEls.viewport.clientWidth || window.innerWidth;
  ledBannerEls.track.style.transform = `translate3d(${ledBannerOffset}px,0,0)`;
  ledBannerRaf = requestAnimationFrame(ledBannerTick);
}

function ledBannerTick(ts) {
  if (!ledBannerState.open || !ledBannerEls || ledBannerState.speed === 'static') {
    ledBannerRaf = 0;
    return;
  }
  if (!ledBannerLastFrame) ledBannerLastFrame = ts;
  const dt = Math.min(0.06, Math.max(0, (ts - ledBannerLastFrame) / 1000));
  ledBannerLastFrame = ts;
  ledBannerOffset -= ledBannerSpeedPx() * dt;
  const trackWidth = ledBannerEls.track.offsetWidth || 1;
  if (ledBannerOffset < -trackWidth) ledBannerOffset = ledBannerEls.viewport.clientWidth;
  ledBannerEls.track.style.transform = `translate3d(${Math.round(ledBannerOffset)}px,0,0)`;
  ledBannerRaf = requestAnimationFrame(ledBannerTick);
}

// ===== 状态设置 =====
function ledBannerSetText(value) {
  ledBannerState.text = String(value == null ? '' : value).slice(0, LED_BANNER_TEXT_MAX);
  ledBannerSavePrefs();
  if (!ledBannerEls) return;
  ledBannerEls.text.textContent = ledBannerState.text || ' ';
  if (ledBannerEls.input.value !== ledBannerState.text) ledBannerEls.input.value = ledBannerState.text;
  ledBannerApplyFont();
  ledBannerRestartScroll();
}

function ledBannerApplyChip(word) {
  const text = String(word || '');
  if (!text) return;
  ledBannerSetText(text);
  const matched = LED_BANNER_PRESETS.find(item => item.member && item.member === text);
  if (matched) ledBannerSetPreset(matched.key);
  else if (text === 'ONER') ledBannerSetPreset('oner');
}

// 统一上色：预设走成员应援色，自定义走「字色 + 底色」取色器
function ledBannerApplyColors() {
  if (!ledBannerEls) return;
  const overlay = ledBannerEls.overlay;
  const preset = ledBannerPresetByKey(ledBannerState.preset);
  const isCustom = !!preset.custom;
  const fg = isCustom ? ledBannerState.custom.text : ledBannerPresetColor(preset);
  const bg = isCustom ? ledBannerState.custom.bg : LED_BANNER_DEFAULT_BG;
  overlay.style.setProperty('--led-color', fg);
  overlay.style.setProperty('--led-glow', ledBannerHexToRgba(fg, 0.82));
  overlay.style.setProperty('--led-tint', ledBannerHexToRgba(fg, isCustom ? 0.14 : 0.2));
  overlay.style.setProperty('--led-bg', bg);
  overlay.classList.toggle('is-light-bg', ledBannerIsLight(bg));
  ledBannerEls.text.classList.toggle('is-oner', preset.key === 'oner');
  ledBannerEls.text.classList.toggle('is-custom', isCustom);
  overlay.querySelectorAll('[data-led-preset]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.ledPreset === preset.key);
  });
  const customPreset = ledBannerActivePresets().find(item => item.custom);
  const customBtn = overlay.querySelector('[data-led-preset="custom"]');
  if (customBtn && customPreset) customBtn.style.setProperty('--dot', ledBannerPresetDot(customPreset));
  if (ledBannerEls.colorText && ledBannerEls.colorText.value.toLowerCase() !== ledBannerState.custom.text.toLowerCase()) {
    ledBannerEls.colorText.value = ledBannerState.custom.text;
  }
  if (ledBannerEls.colorBg && ledBannerEls.colorBg.value.toLowerCase() !== ledBannerState.custom.bg.toLowerCase()) {
    ledBannerEls.colorBg.value = ledBannerState.custom.bg;
  }
}

function ledBannerSetPreset(key) {
  const preset = ledBannerPresetByKey(key);
  ledBannerState.preset = preset.key;
  ledBannerSavePrefs();
  ledBannerApplyColors();
}

function ledBannerSetCustomColor(kind, value) {
  const hex = String(value || '').trim();
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
  // 从预设切到自定义时，先继承当前文字色，避免只改底色却把字色重置
  if (ledBannerState.preset !== 'custom') {
    const current = ledBannerPresetByKey(ledBannerState.preset);
    ledBannerState.custom.text = current.member ? ledBannerMemberColor(current.member) : '#FF4D6D';
  }
  if (kind === 'bg') ledBannerState.custom.bg = hex;
  else ledBannerState.custom.text = hex;
  ledBannerState.preset = 'custom';
  ledBannerApplyColors();
  ledBannerSavePrefs();
}

function ledBannerSetSpeed(key) {
  ledBannerState.speed = LED_BANNER_SPEEDS[key] ? key : 'mid';
  ledBannerSavePrefs();
  if (ledBannerEls) {
    ledBannerEls.overlay.querySelectorAll('[data-led-speed]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.ledSpeed === ledBannerState.speed);
    });
  }
  ledBannerApplyFont();
  ledBannerRestartScroll();
}

function ledBannerSetSize(key) {
  ledBannerState.size = LED_BANNER_SIZES[key] ? key : 'lg';
  ledBannerSavePrefs();
  if (ledBannerEls) {
    ledBannerEls.overlay.querySelectorAll('[data-led-size]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.ledSize === ledBannerState.size);
    });
  }
  ledBannerApplyFont();
  ledBannerRestartScroll();
}

function ledBannerToggleMatrix(force) {
  ledBannerState.matrix = typeof force === 'boolean' ? force : !ledBannerState.matrix;
  ledBannerSavePrefs();
  if (!ledBannerEls) return;
  ledBannerEls.overlay.classList.toggle('is-matrix', ledBannerState.matrix);
  ledBannerEls.matrixToggle.classList.toggle('is-on', ledBannerState.matrix);
}

function ledBannerToggleControls(force) {
  if (!ledBannerEls) return;
  const open = typeof force === 'boolean' ? force : !ledBannerEls.overlay.classList.contains('is-controls-open');
  ledBannerEls.overlay.classList.toggle('is-controls-open', open);
  if (open) {
    clearTimeout(ledBannerHintTimer);
    ledBannerEls.hint.classList.add('is-fade');
  } else if (document.activeElement === ledBannerEls.input) {
    ledBannerEls.input.blur();
  }
}

// ===== 防息屏：支持则申请，不支持静默降级 =====
function ledBannerRequestWakeLock() {
  if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
  if (ledBannerWakeLock && !ledBannerWakeLock.released) return;
  try {
    navigator.wakeLock.request('screen').then(lock => {
      ledBannerWakeLock = lock;
      lock.addEventListener('release', () => {
        if (ledBannerWakeLock === lock) ledBannerWakeLock = null;
      });
    }).catch(() => { ledBannerWakeLock = null; });
  } catch (e) {
    ledBannerWakeLock = null;
  }
}

function ledBannerReleaseWakeLock() {
  if (!ledBannerWakeLock) return;
  try {
    ledBannerWakeLock.release();
  } catch (e) { /* ignore */ }
  ledBannerWakeLock = null;
}

// ===== 开关 =====
function openLedBanner(text, options) {
  // 模式切换后重建面板，避免沿用另一套粉丝预设
  if (ledBannerEls && ledBannerEls.overlay && ledBannerEls.overlay.isConnected
    && ledBannerEls.overlay.dataset.ledMode !== (ledBannerIsToolMode() ? 'tools' : 'full')) {
    ledBannerEls.overlay.remove();
    ledBannerEls = null;
  }
  const els = ensureLedBanner();
  const opts = options || {};
  if (ledBannerIsToolMode() && (text == null || /ONER|岳岳|木子洋|灵超/.test(String(text)))) text = '加油';
  const firstOpen = !ledBannerState.open;
  ledBannerState.open = true;

  if (firstOpen) {
    ledBannerState.prevOverflow = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';
    document.body.classList.add('led-banner-open');
  }
  els.overlay.setAttribute('aria-hidden', 'false');
  els.overlay.classList.add('is-open');
  requestAnimationFrame(() => els.overlay.classList.add('is-visible'));

  if (text != null) ledBannerSetText(text);
  else ledBannerSetText(ledBannerState.text);

  ledBannerSetPreset(opts.preset || ledBannerState.preset);
  ledBannerSetSpeed(opts.speed || ledBannerState.speed);
  ledBannerSetSize(opts.size || ledBannerState.size);
  ledBannerToggleMatrix(ledBannerState.matrix);
  ledBannerToggleControls(false);
  ledBannerApplyLayout();

  // 首次打开给一条轻提示，几秒后自动淡出
  els.hint.classList.remove('is-fade');
  clearTimeout(ledBannerHintTimer);
  ledBannerHintTimer = setTimeout(() => els.hint.classList.add('is-fade'), 3600);

  ledBannerRequestWakeLock();
}

function closeLedBanner() {
  if (!ledBannerState.open) return;
  ledBannerState.open = false;
  if (ledBannerRaf) {
    cancelAnimationFrame(ledBannerRaf);
    ledBannerRaf = 0;
  }
  ledBannerReleaseWakeLock();
  clearTimeout(ledBannerHintTimer);
  document.body.style.overflow = ledBannerState.prevOverflow || '';
  document.body.classList.remove('led-banner-open');
  if (!ledBannerEls) return;
  ledBannerEls.overlay.classList.remove('is-visible', 'is-controls-open');
  if (document.activeElement === ledBannerEls.input) ledBannerEls.input.blur();
  clearTimeout(ledBannerCloseTimer);
  ledBannerCloseTimer = setTimeout(() => {
    if (!ledBannerState.open && ledBannerEls) {
      ledBannerEls.overlay.classList.remove('is-open');
      ledBannerEls.overlay.setAttribute('aria-hidden', 'true');
    }
  }, 220);
}

// 启动即恢复上次的自定义文字 / 颜色 / 字号 / 速度
ledBannerLoadPrefs();
