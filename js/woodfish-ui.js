(function () {
  const STORAGE_COUNT = 'onerland_woodfish_count_v1';
  const STORAGE_SOUND = 'onerland_woodfish_sound_v1';
  const STORAGE_POS = 'onerland_woodfish_pos_v1';
  const STORAGE_HIDDEN = 'onerland_woodfish_hidden_v1';
  const THEME_TEXT = {
    merit: '功德 +1',
    luck: '好运 +1',
    gacha: '欧气 +1'
  };

  // ================= 🥚 连击彩蛋规则表（唯一维护入口，随时增删） =================
  // count：连击次数（两次敲击间隔 ≤ MOKUGYO_COMBO_WINDOW 才计入连击）
  // kind：combo = 常规连击节点；oner = ONER 专属纪念数字
  // color：飘字与光效颜色（粉籍应援色）；label：弹窗内高光提示的短标题
  const MOKUGYO_COMBO_WINDOW = 1200;
  const MOKUGYO_EASTER_EGGS = [
    // —— 常规连击节点 ——
    { count: 10, text: '功德 +1 · 抢票必中', kind: 'combo', glow: 'silver' },
    { count: 52, text: '连击 ×52 · 前排降临', kind: 'combo', glow: 'gold' },
    { count: 99, text: '连击 ×99 · 欧气拉满', kind: 'combo', glow: 'gold' },
    { count: 108, text: '功德圆满 ×108 · 场场有票', kind: 'combo', glow: 'gold' },
    // —— ONER 专属纪念数字（成员生日 / 出道纪念） ——
    { count: 414, text: '414 · 岳岳生日 · 紫色应援', kind: 'oner', color: '#9C73EF', label: '岳岳生日' },
    { count: 709, text: '709 · 木子洋生日 · 玫红应援', kind: 'oner', color: '#F90092', label: '木子洋生日' },
    { count: 818, text: '818 · 灵超生日 · 天蓝应援', kind: 'oner', color: '#32B5E1', label: '灵超生日' },
    { count: 830, text: '830 · ONER 出道纪念 · 团红应援', kind: 'oner', color: '#DD0514', label: 'ONER 出道纪念' },
    { count: 921, text: '921 · ONER 团魂纪念 · 团红应援', kind: 'oner', color: '#DD0514', label: 'ONER 团魂纪念' }
  ];
  window.MOKUGYO_EASTER_EGGS = MOKUGYO_EASTER_EGGS;
  window.MOKUGYO_COMBO_WINDOW = MOKUGYO_COMBO_WINDOW;

  const state = {
    count: 0,
    theme: 'merit',
    customText: '',
    soundOn: true,
    autoOn: false,
    isOpen: false,
    autoTimer: null,
    audioContext: null,
    noiseBuffer: null,
    combo: 0,
    lastStrikeAt: 0
  };
  let keyHandler = null;
  let longPressTimer = null;
  let longPressFired = false;
  let touchStartX = 0;
  let touchStartY = 0;
  let dragActive = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let suppressClickUntil = 0;

  const fabWrap = document.querySelector('.woodfish-fab-wrap');
  const restoreBtn = document.getElementById('woodfish-restore');
  const hideBtn = document.getElementById('woodfish-hide-btn');
  const fab = document.getElementById('woodfish-fab');
  const fabSettings = document.getElementById('woodfish-fab-settings');
  const fabHide = document.getElementById('woodfish-fab-hide');
  const fabFloatLayer = document.getElementById('woodfish-fab-float-layer');
  const modal = document.getElementById('woodfish-modal');
  const hit = document.getElementById('woodfish-hit');
  const floatLayer = document.getElementById('woodfish-float-layer');
  const countNode = document.getElementById('woodfish-count');
  const customInput = document.getElementById('woodfish-custom-text');
  const soundBtn = document.getElementById('woodfish-sound-toggle');
  const soundState = document.getElementById('woodfish-sound-state');
  const autoBtn = document.getElementById('woodfish-auto-toggle');
  const autoState = document.getElementById('woodfish-auto-state');
  if (!fab || !fabSettings || !fabFloatLayer || !modal || !hit || !floatLayer || !countNode) return;

  function readStorage(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try { window.localStorage.setItem(key, String(value)); } catch (e) { /* storage disabled */ }
  }

  function loadState() {
    const storedCount = Number.parseInt(readStorage(STORAGE_COUNT, '0'), 10);
    state.count = Number.isFinite(storedCount) && storedCount > 0 ? storedCount : 0;
    state.soundOn = readStorage(STORAGE_SOUND, '1') !== '0';
  }

  function formatCount(value) {
    return Number(value || 0).toLocaleString('zh-CN');
  }

  function updateCount() {
    countNode.textContent = formatCount(state.count);
  }

  function updateToggleUI() {
    if (soundBtn) {
      soundBtn.classList.toggle('is-on', state.soundOn);
      soundBtn.setAttribute('aria-pressed', String(state.soundOn));
    }
    if (soundState) soundState.textContent = state.soundOn ? '开' : '关';
    if (autoBtn) {
      autoBtn.classList.toggle('is-on', state.autoOn);
      autoBtn.setAttribute('aria-pressed', String(state.autoOn));
    }
    if (autoState) autoState.textContent = state.autoOn ? '开' : '关';
  }

  function updateThemeUI() {
    document.querySelectorAll('[data-woodfish-theme]').forEach(btn => {
      btn.classList.toggle('is-active', state.theme === btn.dataset.woodfishTheme);
    });
    const customWrap = document.getElementById('woodfish-custom-wrap');
    if (customWrap) customWrap.classList.toggle('is-active', state.theme === 'custom');
  }

  function currentFloatText() {
    if (state.theme === 'custom') {
      const text = state.customText.trim();
      if (text) return text.slice(0, 10);
    }
    return THEME_TEXT[state.theme] || THEME_TEXT.merit;
  }

  function ensureAudio() {
    if (!state.soundOn) return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!state.audioContext) {
      try { state.audioContext = new AudioCtor(); } catch (e) { return null; }
    }
    if (state.audioContext.state === 'suspended') state.audioContext.resume().catch(() => {});
    return state.audioContext;
  }

  function noiseBufferFor(ctx) {
    if (state.noiseBuffer) return state.noiseBuffer;
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.035));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const decay = 1 - i / length;
      data[i] = (Math.random() * 2 - 1) * decay * decay;
    }
    state.noiseBuffer = buffer;
    return buffer;
  }

  function playKnock() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const bodyFilter = ctx.createBiquadFilter();
    body.type = 'triangle';
    body.frequency.setValueAtTime(330, now);
    body.frequency.exponentialRampToValueAtTime(155, now + 0.13);
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(1100, now);
    bodyFilter.Q.setValueAtTime(0.8, now);
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.28, now + 0.006);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    body.connect(bodyFilter).connect(bodyGain).connect(ctx.destination);
    body.start(now);
    body.stop(now + 0.24);

    const knock = ctx.createBufferSource();
    const knockGain = ctx.createGain();
    const knockFilter = ctx.createBiquadFilter();
    knock.buffer = noiseBufferFor(ctx);
    knockFilter.type = 'bandpass';
    knockFilter.frequency.setValueAtTime(1250, now);
    knockFilter.Q.setValueAtTime(1.4, now);
    knockGain.gain.setValueAtTime(0.16, now);
    knockGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    knock.connect(knockFilter).connect(knockGain).connect(ctx.destination);
    knock.start(now);
    knock.stop(now + 0.06);
  }

  function spawnFloat(text, target, fromFab, options) {
    if (!target) return;
    const opts = options || {};
    const node = document.createElement('span');
    const classes = [fromFab ? 'woodfish-fab-float' : 'woodfish-float'];
    if (opts.egg) classes.push('is-egg');
    if (opts.glow) classes.push(`is-glow-${opts.glow}`);
    node.className = classes.join(' ');
    node.textContent = text;
    if (opts.color) {
      node.style.color = opts.color;
      node.style.setProperty('--woodfish-egg-glow', opts.color);
    }
    if (!fromFab) node.style.left = `${38 + Math.random() * 24}%`;
    node.style.setProperty('--woodfish-drift', `${-18 + Math.random() * 36}px`);
    target.appendChild(node);
    window.setTimeout(() => node.remove(), opts.egg ? 1500 : 1050);
  }

  // 连击节点光效：在木鱼本体上打一圈对应颜色的微拟态光环
  function playEggGlow(target, color) {
    if (!target) return;
    target.classList.remove('is-egg-glow');
    void target.offsetWidth;
    if (color) target.style.setProperty('--woodfish-egg-glow', color);
    target.classList.add('is-egg-glow');
    window.setTimeout(() => target.classList.remove('is-egg-glow'), 1000);
  }

  // 弹窗内的高光提示条（只在设置弹窗打开时出现）
  function showEggToast(egg) {
    if (!egg || !state.isOpen) return;
    const dialog = modal.querySelector('.woodfish-dialog');
    if (!dialog) return;
    const node = document.createElement('div');
    node.className = `woodfish-egg-toast${egg.kind === 'oner' ? ' is-oner' : ''}`;
    if (egg.color) node.style.setProperty('--woodfish-egg-glow', egg.color);
    node.textContent = egg.kind === 'oner' ? `✨ ${egg.label || 'ONER 纪念彩蛋'} · ${egg.count} 连击` : `✨ ${egg.text}`;
    dialog.appendChild(node);
    window.setTimeout(() => node.remove(), 2300);
  }

  function triggerEasterEgg(egg, fromFab) {
    if (!egg) return;
    const layer = fromFab ? fabFloatLayer : floatLayer;
    spawnFloat(egg.text, layer, fromFab, { egg: true, glow: egg.glow, color: egg.color });
    playEggGlow(fromFab ? fab : hit, egg.color || (egg.glow === 'gold' ? '#D4A017' : '#94A3B8'));
    showEggToast(egg);
    try {
      if (navigator.vibrate) navigator.vibrate(egg.kind === 'oner' ? [18, 40, 18] : 22);
    } catch (e) { /* 不支持震动则忽略 */ }
  }

  function playPressAnimation(node) {
    const target = node || hit;
    target.classList.remove('is-striking');
    void target.offsetWidth;
    target.classList.add('is-striking');
    window.setTimeout(() => target.classList.remove('is-striking'), 180);
  }

  function findEasterEgg(combo) {
    if (!combo) return null;
    return MOKUGYO_EASTER_EGGS.find(egg => Number(egg.count) === Number(combo)) || null;
  }

  function strike(origin) {
    state.count += 1;
    writeStorage(STORAGE_COUNT, state.count);
    updateCount();
    const fromFab = origin === 'fab';
    playPressAnimation(fromFab ? fab : hit);
    const isAuto = origin === 'auto';
    const now = Date.now();
    if (isAuto) {
      // 自动连敲不计入连击，避免彩蛋被脚本刷屏
      state.combo = 0;
    } else {
      state.combo = now - state.lastStrikeAt <= MOKUGYO_COMBO_WINDOW ? state.combo + 1 : 1;
      state.lastStrikeAt = now;
    }
    const egg = isAuto ? null : findEasterEgg(state.combo);
    if (egg) {
      triggerEasterEgg(egg, fromFab);
    } else {
      spawnFloat(currentFloatText(), fromFab ? fabFloatLayer : floatLayer, fromFab);
    }
    playKnock();
  }

  function startAuto() {
    stopAuto();
    if (!state.isOpen || !state.autoOn) return;
    state.autoTimer = window.setInterval(() => strike('auto'), 420);
  }

  function stopAuto() {
    if (state.autoTimer) {
      window.clearInterval(state.autoTimer);
      state.autoTimer = null;
    }
  }

  function onKeydown(event) {
    if (!state.isOpen) return;
    if (event.key === 'Escape') {
      closeWoodfish();
      return;
    }
    if (event.code !== 'Space' && event.key !== ' ') return;
    const el = document.activeElement;
    const tag = el && el.tagName ? el.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable)) return;
    event.preventDefault();
    strike();
  }

  function openWoodfish() {
    loadState();
    state.isOpen = true;
    updateCount();
    updateToggleUI();
    updateThemeUI();
    if (customInput) customInput.value = state.customText;
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    fabSettings.setAttribute('aria-expanded', 'true');
    if (!keyHandler) {
      keyHandler = onKeydown;
      document.addEventListener('keydown', keyHandler);
    }
    if (state.autoOn) startAuto();
  }

  function closeWoodfish() {
    state.isOpen = false;
    stopAuto();
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    fabSettings.setAttribute('aria-expanded', 'false');
    if (keyHandler) {
      document.removeEventListener('keydown', keyHandler);
      keyHandler = null;
    }
  }

  function clampPos(x, y) {
    const w = fabWrap ? fabWrap.offsetWidth || 48 : 48;
    const h = fabWrap ? fabWrap.offsetHeight || 48 : 48;
    const maxX = Math.max(0, window.innerWidth - w - 4);
    const maxY = Math.max(0, window.innerHeight - h - 4);
    return {
      x: Math.min(maxX, Math.max(4, x)),
      y: Math.min(maxY, Math.max(4, y))
    };
  }

  function applyPos(x, y) {
    if (!fabWrap) return;
    const pos = clampPos(x, y);
    fabWrap.classList.add('is-dragged');
    fabWrap.style.left = pos.x + 'px';
    fabWrap.style.top = pos.y + 'px';
    return pos;
  }

  function savePos(x, y) {
    writeStorage(STORAGE_POS, JSON.stringify({ x: Math.round(x), y: Math.round(y) }));
  }

  function restorePos() {
    if (!fabWrap) return;
    let saved = null;
    try {
      saved = JSON.parse(readStorage(STORAGE_POS, 'null'));
    } catch (e) { saved = null; }
    if (!saved || typeof saved.x !== 'number' || typeof saved.y !== 'number') return;
    const pos = applyPos(saved.x, saved.y);
    if (pos) savePos(pos.x, pos.y);
  }

  function applyHidden() {
    const hidden = readStorage(STORAGE_HIDDEN, '0') === '1';
    if (fabWrap) fabWrap.classList.toggle('is-hidden', hidden);
    if (restoreBtn) {
      restoreBtn.classList.toggle('hidden', !hidden);
      restoreBtn.setAttribute('aria-hidden', hidden ? 'false' : 'true');
    }
  }

  function setHidden(hidden) {
    writeStorage(STORAGE_HIDDEN, hidden ? '1' : '0');
    applyHidden();
    if (hidden) closeWoodfish();
  }

  function bindDrag() {
    if (!fabWrap) return;
    const onDown = event => {
      if (event.button != null && event.button !== 0) return;
      const point = event.touches ? event.touches[0] : event;
      if (!point) return;
      dragActive = true;
      dragMoved = false;
      dragStartX = point.clientX;
      dragStartY = point.clientY;
      const rect = fabWrap.getBoundingClientRect();
      dragOffsetX = point.clientX - rect.left;
      dragOffsetY = point.clientY - rect.top;
    };
    const onMove = event => {
      if (!dragActive) return;
      const point = event.touches ? event.touches[0] : event;
      if (!point) return;
      const dx = point.clientX - dragStartX;
      const dy = point.clientY - dragStartY;
      if (!dragMoved && Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      dragMoved = true;
      clearLongPress();
      longPressFired = false;
      applyPos(point.clientX - dragOffsetX, point.clientY - dragOffsetY);
      if (event.cancelable) event.preventDefault();
    };
    const onUp = () => {
      if (!dragActive) return;
      dragActive = false;
      if (!dragMoved) return;
      suppressClickUntil = Date.now() + 360;
      const rect = fabWrap.getBoundingClientRect();
      const pos = applyPos(rect.left, rect.top);
      if (pos) savePos(pos.x, pos.y);
    };
    fabWrap.addEventListener('pointerdown', onDown, { passive: true });
    fabWrap.addEventListener('pointermove', onMove);
    fabWrap.addEventListener('pointerup', onUp);
    fabWrap.addEventListener('pointercancel', onUp);
    window.addEventListener('resize', () => {
      if (!fabWrap.classList.contains('is-dragged')) return;
      const rect = fabWrap.getBoundingClientRect();
      const pos = applyPos(rect.left, rect.top);
      if (pos) savePos(pos.x, pos.y);
    });
  }

  function clearLongPress() {
    if (longPressTimer) { window.clearTimeout(longPressTimer); longPressTimer = null; }
  }

  function clearWoodfishSelection() {
    try {
      const selection = window.getSelection && window.getSelection();
      if (selection && typeof selection.removeAllRanges === 'function') selection.removeAllRanges();
    } catch (e) { /* 忽略不支持 */ }
  }

  fab.addEventListener('touchstart', event => {
    const touch = event.changedTouches && event.changedTouches[0];
    if (!touch) return;
    clearLongPress();
    longPressFired = false;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    longPressTimer = window.setTimeout(() => {
      longPressFired = true;
      clearWoodfishSelection();
      openWoodfish();
    }, 450);
  }, { passive: true });

  fab.addEventListener('touchmove', event => {
    const touch = event.changedTouches && event.changedTouches[0];
    if (!touch) return;
    if (Math.abs(touch.clientX - touchStartX) > 12 || Math.abs(touch.clientY - touchStartY) > 12) clearLongPress();
  }, { passive: true });

  fab.addEventListener('touchend', () => {
    clearLongPress();
    clearWoodfishSelection();
  });
  fab.addEventListener('touchcancel', () => {
    clearLongPress();
    clearWoodfishSelection();
  });
  fab.addEventListener('click', () => {
    if (Date.now() < suppressClickUntil) return;
    if (longPressFired) { longPressFired = false; return; }
    strike('fab');
  });
  [fab, fabSettings].forEach(node => {
    node.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      clearWoodfishSelection();
      if (node === fab) openWoodfish();
    });
  });
  fabSettings.addEventListener('click', event => {
    event.stopPropagation();
    openWoodfish();
  });
  hit.addEventListener('click', () => strike('modal'));
  hit.addEventListener('contextmenu', event => event.preventDefault());
  document.querySelectorAll('[data-woodfish-theme]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.theme = btn.dataset.woodfishTheme || 'merit';
      updateThemeUI();
    });
  });
  if (customInput) {
    customInput.addEventListener('input', () => {
      state.customText = customInput.value.slice(0, 10);
      if (state.customText.trim()) state.theme = 'custom';
      else if (state.theme === 'custom') state.theme = 'merit';
      updateThemeUI();
    });
  }
  if (hideBtn) {
    hideBtn.addEventListener('click', () => setHidden(true));
  }
  if (fabHide) {
    fabHide.addEventListener('click', event => {
      event.stopPropagation();
      event.preventDefault();
      setHidden(true);
    });
  }
  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => setHidden(false));
  }
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      state.soundOn = !state.soundOn;
      writeStorage(STORAGE_SOUND, state.soundOn ? '1' : '0');
      updateToggleUI();
      if (state.soundOn) playKnock();
    });
  }
  if (autoBtn) {
    autoBtn.addEventListener('click', () => {
      state.autoOn = !state.autoOn;
      updateToggleUI();
      if (state.autoOn) startAuto();
      else stopAuto();
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAuto();
    else if (state.isOpen && state.autoOn) startAuto();
  });

  loadState();
  restorePos();
  applyHidden();
  bindDrag();
  updateCount();
  updateToggleUI();
  updateThemeUI();
  window.openWoodfish = openWoodfish;
  window.closeWoodfish = closeWoodfish;
})();
