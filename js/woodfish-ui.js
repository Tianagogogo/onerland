(function () {
  const STORAGE_COUNT = 'onerland_woodfish_count_v1';
  const STORAGE_SOUND = 'onerland_woodfish_sound_v1';
  const THEME_TEXT = {
    merit: '功德 +1',
    luck: '好运 +1',
    gacha: '欧气 +1'
  };
  const state = {
    count: 0,
    theme: 'merit',
    customText: '',
    soundOn: true,
    autoOn: false,
    isOpen: false,
    autoTimer: null,
    audioContext: null,
    noiseBuffer: null
  };
  let keyHandler = null;
  let longPressTimer = null;
  let longPressFired = false;
  let touchStartX = 0;
  let touchStartY = 0;

  const fab = document.getElementById('woodfish-fab');
  const fabSettings = document.getElementById('woodfish-fab-settings');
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

  function spawnFloat(text, target, fromFab) {
    if (!target) return;
    const node = document.createElement('span');
    node.className = fromFab ? 'woodfish-fab-float' : 'woodfish-float';
    node.textContent = text;
    if (!fromFab) node.style.left = `${38 + Math.random() * 24}%`;
    node.style.setProperty('--woodfish-drift', `${-18 + Math.random() * 36}px`);
    target.appendChild(node);
    window.setTimeout(() => node.remove(), 1050);
  }

  function playPressAnimation(node) {
    const target = node || hit;
    target.classList.remove('is-striking');
    void target.offsetWidth;
    target.classList.add('is-striking');
    window.setTimeout(() => target.classList.remove('is-striking'), 180);
  }

  function strike(origin) {
    state.count += 1;
    writeStorage(STORAGE_COUNT, state.count);
    updateCount();
    const fromFab = origin === 'fab';
    playPressAnimation(fromFab ? fab : hit);
    spawnFloat(currentFloatText(), fromFab ? fabFloatLayer : floatLayer, fromFab);
    playKnock();
  }

  function startAuto() {
    stopAuto();
    if (!state.isOpen || !state.autoOn) return;
    state.autoTimer = window.setInterval(strike, 420);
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
  updateCount();
  updateToggleUI();
  updateThemeUI();
  window.openWoodfish = openWoodfish;
  window.closeWoodfish = closeWoodfish;
})();
