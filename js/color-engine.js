/* ONERLAND 现场修图 · sRGB 调色引擎与 USM（纯本地） */
(function () {
  if (window.ONER_COLOR) return;
  const TINTS = {
    none: [1, 1, 1],
    deyelllow: [0.97, 0.99, 1.07],
    depurple: [0.98, 1.06, 0.95],
    deblue: [1.06, 1.01, 0.93],
    stagewhite: [1.02, 1.00, 1.02]
  };
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smoothstep(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function buildCurveLut(points) {
    let pts = (Array.isArray(points) ? points : []).map(p => ({ x: clamp01(+p[0] || 0), y: clamp01(+p[1] || 0) })).sort((a, b) => a.x - b.x);
    if (pts.length < 2) pts = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
    // 保证 x 严格递增与 Δx≥0.02
    const clean = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const prev = clean[clean.length - 1];
      let x = Math.max(pts[i].x, prev.x + 0.02);
      if (x > 1) break;
      clean.push({ x, y: pts[i].y });
    }
    if (clean.length < 2) clean.push({ x: 1, y: 1 });
    if (clean[clean.length - 1].x < 0.98) clean.push({ x: 1, y: clean[clean.length - 1].y });
    // Fritsch-Carlson 单调三次样条
    const n = clean.length, dx = [], dy = [], m = [];
    for (let i = 0; i < n - 1; i++) { dx.push(clean[i + 1].x - clean[i].x); dy.push(clean[i + 1].y - clean[i].y); }
    const d = dx.map((v, i) => dy[i] / v);
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    const lut = new Uint8Array(256);
    for (let px = 0; px < 256; px++) {
      const x = px / 255;
      let k = 0; while (k < n - 2 && x > clean[k + 1].x) k++;
      const h = dx[k], t = clamp01((x - clean[k].x) / h);
      const t2 = t * t, t3 = t2 * t;
      const y = (2 * t3 - 3 * t2 + 1) * clean[k].y + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * clean[k + 1].y + (t3 - t2) * h * m[k + 1];
      lut[px] = Math.round(clamp01(y) * 255);
    }
    return lut;
  }
  function rgbToHsl(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0; const l = (max + min) / 2;
    const dlt = max - min; const s = dlt === 0 ? 0 : dlt / (1 - Math.abs(2 * l - 1));
    if (dlt !== 0) {
      if (max === r) h = ((g - b) / dlt) % 6; else if (max === g) h = (b - r) / dlt + 2; else h = (r - g) / dlt + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s, hp = ((h % 360) + 360) % 360 / 60, x = c * (1 - Math.abs(hp % 2 - 1));
    let r = 0, g = 0, b = 0;
    if (hp < 1) [r, g, b] = [c, x, 0]; else if (hp < 2) [r, g, b] = [x, c, 0]; else if (hp < 3) [r, g, b] = [0, c, x];
    else if (hp < 4) [r, g, b] = [0, x, c]; else if (hp < 5) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
    const m = l - c / 2; return [r + m, g + m, b + m];
  }
  function hslWeight(h, center, half) {
    const d = Math.abs(((h - center + 540) % 360) - 180);
    if (d >= half) return 0;
    return 0.5 * (1 + Math.cos(Math.PI * d / half));
  }
  function isIdentityCurve(points) {
    const pts = Array.isArray(points) ? points : [];
    if (pts.length <= 2) return true;
    return pts.every(p => Math.abs((+p[0] || 0) - (+p[1] || 0)) < 0.002);
  }
  const HSL_BANDS = [
    { key: 'red', center: 0, half: 38 },
    { key: 'orange', center: 30, half: 32 },
    { key: 'yellow', center: 60, half: 34 },
    { key: 'green', center: 120, half: 42 },
    { key: 'aqua', center: 180, half: 40 },
    { key: 'blue', center: 240, half: 44 },
    { key: 'purple', center: 280, half: 38 },
    { key: 'magenta', center: 320, half: 42 }
  ];
  function applyColorToImageData(imageData, color) {
    const c = color || {};
    const data = imageData.data;
    const tint = TINTS[c.tint || 'none'] || TINTS.none;
    const ts = Math.max(0, Math.min(1, (c.tintStrength == null ? 100 : +c.tintStrength) / 100));
    const evMul = Math.pow(2, (+c.exposure || 0) * 0.65);
    const hi = (+c.highlights || 0) / 100 * 0.35;
    const sh = (+c.shadows || 0) / 100 * 0.35;
    const temp = Math.max(-100, Math.min(100, +c.temperature || 0)) / 100;
    const contrast = Math.max(-100, Math.min(100, +c.contrast || 0)) / 100;
    const satAdj = Math.max(-100, Math.min(100, +c.saturation || 0)) / 100;
    const brightR = Math.max(-100, Math.min(100, +c.brightR || 0)) / 100;
    const brightG = Math.max(-100, Math.min(100, +c.brightG || 0)) / 100;
    const brightB = Math.max(-100, Math.min(100, +c.brightB || 0)) / 100;
    const hsl = c.hsl || {};
    const hAdj = +hsl.h || 0, sAdj = +hsl.s || 0, lAdj = +hsl.l || 0;
    const needGlobalHsl = hAdj !== 0 || sAdj !== 0 || lAdj !== 0;
    const channels = c.hslChannels || {};
    const activeBands = HSL_BANDS.map(band => {
      const v = channels[band.key] || {};
      return { center: band.center, half: band.half, h: +v.h || 0, s: +v.s || 0, l: +v.l || 0 };
    }).filter(b => b.h !== 0 || b.s !== 0 || b.l !== 0);
    const needHsl = needGlobalHsl || activeBands.length > 0;
    const curveSets = c.curves && typeof c.curves === 'object' ? c.curves : null;
    const makeLut = pts => (Array.isArray(pts) && pts.length >= 2 && !isIdentityCurve(pts)) ? buildCurveLut(pts) : null;
    const curveRgbPts = curveSets && Array.isArray(curveSets.rgb) ? curveSets.rgb : c.curvePoints;
    const lutRgb = makeLut(curveRgbPts);
    const lutR = curveSets ? makeLut(curveSets.r) : null;
    const lutG = curveSets ? makeLut(curveSets.g) : null;
    const lutB = curveSets ? makeLut(curveSets.b) : null;
    const lutAll = curveSets ? null : (Array.isArray(c.curvePointsAll) ? makeLut(c.curvePointsAll) : null);
    const needCurve = !!(lutRgb || lutR || lutG || lutB || lutAll);
    const tintR = 1 + (tint[0] - 1) * ts, tintG = 1 + (tint[1] - 1) * ts, tintB = 1 + (tint[2] - 1) * ts;
    const tempR = 1 + 0.20 * temp, tempG = 1 + 0.035 * temp, tempB = 1 - 0.20 * temp;
    const contrastFactor = 1 + contrast * 0.8;
    const satFactor = 1 + satAdj;
    for (let i = 0; i < data.length; i += 4) {
      let r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
      // 1. 去偏色（高饱和保护）
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const wProt = 1 - 0.6 * clamp01((mx - mn) / (mx + 1e-5));
      r *= 1 + (tintR - 1) * wProt; g *= 1 + (tintG - 1) * wProt; b *= 1 + (tintB - 1) * wProt;
      // 2. 色温（暖→加红减蓝，冷→减红加蓝）
      if (temp !== 0) { r *= tempR; g *= tempG; b *= tempB; }
      // 3. 曝光 + 红绿蓝分通道亮度
      if (evMul !== 1) { r *= evMul; g *= evMul; b *= evMul; }
      if (brightR) r *= 1 + brightR * 0.8;
      if (brightG) g *= 1 + brightG * 0.8;
      if (brightB) b *= 1 + brightB * 0.8;
      // 4. 对比度（以 0.5 中点为轴，S 曲线近似）
      if (contrast !== 0) { r = (r - 0.5) * contrastFactor + 0.5; g = (g - 0.5) * contrastFactor + 0.5; b = (b - 0.5) * contrastFactor + 0.5; }
      // 5. 高光 / 阴影
      const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hiW = smoothstep(0.45, 0.95, Y), shW = 1 - smoothstep(0.05, 0.55, Y);
      const delta = hi * hiW + sh * shW;
      if (delta !== 0) { r += delta; g += delta; b += delta; }
      r = clamp01(r); g = clamp01(g); b = clamp01(b);
      // 6. 全局饱和度
      if (satAdj !== 0) {
        const Ys = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = clamp01(Ys + (r - Ys) * satFactor); g = clamp01(Ys + (g - Ys) * satFactor); b = clamp01(Ys + (b - Ys) * satFactor);
      }
      // 7. HSL（全图 + 分色相通道余弦羽化）
      if (needHsl) {
        let [h, s, l] = rgbToHsl(r, g, b);
        if (needGlobalHsl) {
          h += hAdj;
          s = clamp01(s + (sAdj / 100) * (0.6 + 0.4 * s));
          l = clamp01(l + (lAdj / 100) * (1 - Math.abs(2 * l - 1)) * 0.6);
        }
        if (activeBands.length) {
          let dh = 0, ds = 0, dl = 0;
          for (let bi = 0; bi < activeBands.length; bi++) {
            const band = activeBands[bi];
            const w = hslWeight(h, band.center, band.half);
            if (w > 0) { dh += band.h * w; ds += (band.s / 100) * w; dl += (band.l / 100) * w; }
          }
          if (dh || ds || dl) {
            h += dh;
            s = clamp01(s + ds * (0.6 + 0.4 * s));
            l = clamp01(l + dl * (1 - Math.abs(2 * l - 1)) * 0.6);
          }
        }
        [r, g, b] = hslToRgb(h, s, l);
      }
      // 8. 曲线（RGB 总通道 + 红/绿/蓝分通道 LUT）
      if (needCurve) {
        let R = Math.round(clamp01(r) * 255), G = Math.round(clamp01(g) * 255), B = Math.round(clamp01(b) * 255);
        if (lutAll) { R = lutAll[R]; G = lutAll[G]; B = lutAll[B]; }
        if (lutRgb) { R = lutRgb[R]; G = lutRgb[G]; B = lutRgb[B]; }
        if (lutR) R = lutR[R];
        if (lutG) G = lutG[G];
        if (lutB) B = lutB[B];
        data[i] = R; data[i + 1] = G; data[i + 2] = B;
      } else {
        data[i] = Math.round(clamp01(r) * 255); data[i + 1] = Math.round(clamp01(g) * 255); data[i + 2] = Math.round(clamp01(b) * 255);
      }
    }
    return imageData;
  }
  function applyUSM(canvas, sharpen) {
    const s = sharpen || {};
    const amount = +s.amount || 0, radius = Math.max(0.5, Math.min(2.5, +s.radius || 1)), threshold = Math.max(0, +s.threshold || 0);
    if (amount <= 0 || canvas.width < 3 || canvas.height < 3) return canvas;
    const ctx = canvas.getContext('2d');
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const src = img.data, w = canvas.width, h = canvas.height;
    const tmp = new Float32Array(w * h * 3);
    const sigma = radius, k = Math.min(4, Math.max(1, Math.ceil(sigma * 2.5)));
    const kernel = []; let sum = 0;
    for (let i = -k; i <= k; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); kernel.push(v); sum += v; }
    for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
    // 可分离高斯：横向
    const tmp2 = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = -k; j <= k; j++) { const xx = Math.min(w - 1, Math.max(0, x + j)), wt = kernel[j + k], p = (y * w + xx) * 4; r += src[p] * wt; g += src[p + 1] * wt; b += src[p + 2] * wt; }
      const q = (y * w + x) * 3; tmp2[q] = r; tmp2[q + 1] = g; tmp2[q + 2] = b;
    }
    // 纵向
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = -k; j <= k; j++) { const yy = Math.min(h - 1, Math.max(0, y + j)), wt = kernel[j + k], q = (yy * w + x) * 3; r += tmp2[q] * wt; g += tmp2[q + 1] * wt; b += tmp2[q + 2] * wt; }
      const q = (y * w + x) * 3; tmp[q] = r; tmp[q + 1] = g; tmp[q + 2] = b;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4, q = (y * w + x) * 3;
      const luma = 0.2126 * src[p] + 0.7152 * src[p + 1] + 0.0722 * src[p + 2];
      const damp = luma < 45 ? Math.max(0.35, luma / 45) : 1;
      for (let c = 0; c < 3; c++) {
        const diff = src[p + c] - tmp[q + c];
        if (Math.abs(diff) > threshold) src[p + c] = Math.max(0, Math.min(255, src[p + c] + diff * amount * damp));
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }
  window.ONER_COLOR = { TINTS, buildCurveLut, applyColorToImageData, applyUSM, rgbToHsl, hslToRgb, clamp01, smoothstep, isIdentityCurve, HSL_BANDS };
})();
