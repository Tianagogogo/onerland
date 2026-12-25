/* ONERLAND 现场修图 · JPEG EXIF 白名单解析与重建（零依赖，小端 TIFF） */
(function () {
  if (window.ONER_EXIF) return;
  const ALLOWED = {
    0x010F: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0xA434: 'LensModel',
    0x829D: 'FNumber', 0x829A: 'ExposureTime', 0x8827: 'ISOSpeedRatings',
    0x920A: 'FocalLength', 0x9003: 'DateTimeOriginal', 0x9004: 'CreateDate', 0x9011: 'OffsetTimeOriginal'
  };
  function ascii(bytes, start, len) {
    let out = '';
    for (let i = 0; i < len && start + i < bytes.length; i++) {
      const c = bytes[start + i];
      if (c === 0) break;
      out += String.fromCharCode(c);
    }
    return out.trim();
  }
  function parseTiff(bytes, tiffStart) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset + tiffStart, bytes.length - tiffStart);
    if (dv.byteLength < 8) return null;
    const order = dv.getUint16(0, false);
    const le = order === 0x4949;
    if (!le && order !== 0x4D4D) return null;
    if (dv.getUint16(2, le) !== 42) return null;
    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 10: 8 };
    function readVal(type, count, off, inBytes) {
      const sz = (typeSize[type] || 1) * count;
      const at = inBytes ? off : dv.getUint32(off, le);
      if (at < 0 || at + sz > dv.byteLength) return null;
      if (type === 2) return ascii(new Uint8Array(dv.buffer, dv.byteOffset + at, sz), 0, sz);
      if (type === 3) return count === 1 ? dv.getUint16(at, le) : Array.from({ length: count }, (_, i) => dv.getUint16(at + i * 2, le));
      if (type === 4) return count === 1 ? dv.getUint32(at, le) : Array.from({ length: count }, (_, i) => dv.getUint32(at + i * 4, le));
      if (type === 5) {
        const arr = Array.from({ length: count }, (_, i) => [dv.getUint32(at + i * 8, le), dv.getUint32(at + i * 8 + 4, le) || 1]);
        return count === 1 ? arr[0] : arr;
      }
      if (type === 10) {
        const arr = Array.from({ length: count }, (_, i) => [dv.getInt32(at + i * 8, le), dv.getInt32(at + i * 8 + 4, le) || 1]);
        return count === 1 ? arr[0] : arr;
      }
      return null;
    }
    function readIfd(offset) {
      const out = {};
      if (offset <= 0 || offset + 2 > dv.byteLength) return out;
      const n = dv.getUint16(offset, le);
      for (let i = 0; i < n; i++) {
        const e = offset + 2 + i * 12;
        if (e + 12 > dv.byteLength) break;
        const tag = dv.getUint16(e, le);
        const type = dv.getUint16(e + 2, le);
        const count = dv.getUint32(e + 4, le);
        const sz = (typeSize[type] || 1) * count;
        const val = readVal(type, count, e + 8, sz <= 4);
        if (val != null) out[tag] = { type, count, value: val };
      }
      return out;
    }
    const ifd0 = readIfd(dv.getUint32(4, le));
    const fields = {};
    Object.keys(ALLOWED).forEach(t => { if (ifd0[t]) fields[ALLOWED[t]] = ifd0[t].value; });
    const exifPtr = ifd0[0x8769] && ifd0[0x8769].value;
    const exifIfd = exifPtr ? readIfd(exifPtr) : {};
    Object.keys(ALLOWED).forEach(t => {
      const e = exifIfd[t] || ifd0[t];
      if (e) fields[ALLOWED[t]] = e.value;
    });
    let gps = null;
    const gpsPtr = ifd0[0x8825] && ifd0[0x8825].value;
    if (gpsPtr) {
      const g = readIfd(gpsPtr);
      if (g[0x0002] && g[0x0004]) {
        gps = {
          latRef: g[0x0001] ? g[0x0001].value : 'N', lat: g[0x0002].value,
          lonRef: g[0x0003] ? g[0x0003].value : 'E', lon: g[0x0004].value,
          altRef: g[0x0005] ? g[0x0005].value : 0, alt: g[0x0006] ? g[0x0006].value : null
        };
      }
    }
    return { fields, gps };
  }
  function parseJpeg(bytes) {
    if (!bytes || bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
    let i = 2;
    while (i + 4 <= bytes.length) {
      if (bytes[i] !== 0xFF) { i++; continue; }
      const m = bytes[i + 1];
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
      if (m === 0xDA || m === 0xD9) break;
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (m === 0xE1 && len >= 8 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66) {
        try { return parseTiff(bytes.subarray(i + 4, i + 2 + len), 6); } catch (_) { return null; }
      }
      i += 2 + len;
    }
    return null;
  }
  function bytesToUi8(blob) { return blob instanceof Uint8Array ? blob : new Uint8Array(blob); }
  function buildApp1(fields, gps, width, height) {
    const enc = new TextEncoder();
    function ifdBytes(entries, ifdOffset, poolStart, startPoolOffset) {
      entries.sort((a, b) => a.tag - b.tag);
      return { entries };
    }
    // 两遍布局：IFD0 / ExifIFD / GPSIFD 表 + 值池
    const f = fields || {};
    const entries0 = [];
    const entriesE = [];
    const entriesG = [];
    function add(list, tag, type, value) { list.push({ tag, type, value }); }
    add(entries0, 0x0100, 4, width); add(entries0, 0x0101, 4, height); add(entries0, 0x0112, 3, 1);
    if (f.Make) add(entries0, 0x010F, 2, String(f.Make));
    if (f.Model) add(entries0, 0x0110, 2, String(f.Model));
    add(entries0, 0x0131, 2, f.Software ? `${f.Software} / ONERLAND` : 'ONERLAND Studio');
    if (f.LensModel) add(entriesE, 0xA434, 2, String(f.LensModel));
    if (f.FNumber) add(entriesE, 0x829D, 5, f.FNumber);
    if (f.ExposureTime) add(entriesE, 0x829A, 5, f.ExposureTime);
    if (f.ISOSpeedRatings != null) add(entriesE, 0x8827, 3, Array.isArray(f.ISOSpeedRatings) ? Number(f.ISOSpeedRatings[0]) : Number(f.ISOSpeedRatings));
    if (f.FocalLength) add(entriesE, 0x920A, 5, f.FocalLength);
    if (f.DateTimeOriginal) add(entriesE, 0x9003, 2, String(f.DateTimeOriginal));
    if (f.CreateDate) add(entriesE, 0x9004, 2, String(f.CreateDate));
    if (f.OffsetTimeOriginal) add(entriesE, 0x9011, 2, String(f.OffsetTimeOriginal));
    add(entriesE, 0xA002, 4, width); add(entriesE, 0xA003, 4, height);
    if (gps && gps.lat && gps.lon) {
      add(entriesG, 0x0001, 2, String(gps.latRef || 'N'));
      add(entriesG, 0x0002, 5, gps.lat);
      add(entriesG, 0x0003, 2, String(gps.lonRef || 'E'));
      add(entriesG, 0x0004, 5, gps.lon);
      if (gps.alt != null) { add(entriesG, 0x0005, 1, Number(gps.altRef) || 0); add(entriesG, 0x0006, 5, gps.alt); }
    }
    // 添加指针条目（稍后填值）
    const ptrExif = { tag: 0x8769, type: 4, value: 0 };
    const ptrGps = { tag: 0x8825, type: 4, value: 0 };
    entries0.push(ptrExif);
    if (entriesG.length) entries0.push(ptrGps);
    entries0.sort((a, b) => a.tag - b.tag); entriesE.sort((a, b) => a.tag - b.tag); entriesG.sort((a, b) => a.tag - b.tag);
    function valSize(e) { if (e.type === 2) return enc.encode(e.value).length + 1; if (e.type === 1) return e.value.length || 1; return e.type === 3 ? 2 : e.type === 4 ? 4 : 8 * ((Array.isArray(e.value) && Array.isArray(e.value[0])) ? e.value.length : (Array.isArray(e.value) && e.type === 5 ? 1 : 1)); }
    function encVal(e) {
      const sz = valSize(e); const b = new Uint8Array(sz); const dv = new DataView(b.buffer);
      if (e.type === 2) { b.set(enc.encode(e.value)); b[sz - 1] = 0; }
      else if (e.type === 1) { if (Array.isArray(e.value)) b.set(e.value); else b[0] = e.value; }
      else if (e.type === 3) dv.setUint16(0, e.value >>> 0, true);
      else if (e.type === 4) dv.setUint32(0, e.value >>> 0, true);
      else if (e.type === 5) {
        const rat = (v) => Array.isArray(v) ? v : [v, 1];
        if (Array.isArray(e.value) && Array.isArray(e.value[0])) e.value.forEach((r, i) => { const rr = rat(r); dv.setUint32(i * 8, rr[0] >>> 0, true); dv.setUint32(i * 8 + 4, rr[1] >>> 0, true); });
        else { const rr = rat(e.value); dv.setUint32(0, rr[0] >>> 0, true); dv.setUint32(4, rr[1] >>> 0, true); }
      }
      return b;
    }
    // 计算表大小与 offset
    const tiffHeader = 8;
    const ifd0Off = tiffHeader;
    const ifd0Size = 2 + entries0.length * 12 + 4;
    const exifOff = ifd0Off + ifd0Size;
    const exifSize = 2 + entriesE.length * 12 + 4;
    ptrExif.value = exifOff;
    let gpsOff = exifOff + exifSize;
    if (entriesG.length) { ptrGps.value = gpsOff; }
    const gpsSize = entriesG.length ? 2 + entriesG.length * 12 + 4 : 0;
    let poolOff = gpsOff + gpsSize;
    const poolParts = [];
    function emitIfd(entries) {
      const out = new Uint8Array(2 + entries.length * 12 + 4); const dv = new DataView(out.buffer); dv.setUint16(0, entries.length, true);
      entries.forEach((e, i) => {
        const at = 2 + i * 12; dv.setUint16(at, e.tag, true); dv.setUint16(at + 2, e.type, true);
        const sz = valSize(e);
        dv.setUint32(at + 4, e.type === 2 ? enc.encode(e.value).length + 1 : (e.type === 3 || e.type === 4 || e.type === 1 ? (e.type === 1 && !Array.isArray(e.value) ? 1 : (Array.isArray(e.value) && e.type !== 5 ? e.value.length : 1)) : (Array.isArray(e.value) && Array.isArray(e.value[0]) ? e.value.length : 1)), true);
        const val = encVal(e);
        if (sz <= 4) out.set(val, at + 8);
        else { dv.setUint32(at + 8, poolOff, true); poolParts.push(val); poolOff += sz; }
      });
      return out;
    }
    const b0 = emitIfd(entries0), bE = emitIfd(entriesE), bG = entriesG.length ? emitIfd(entriesG) : new Uint8Array(0);
    const total = 8 + b0.length + bE.length + bG.length + poolParts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total); const dv = new DataView(out.buffer);
    out[0] = 0x49; out[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, ifd0Off, true);
    let p = 8; out.set(b0, p); p += b0.length; out.set(bE, p); p += bE.length; if (bG.length) { out.set(bG, p); p += bG.length; }
    poolParts.forEach(part => { out.set(part, p); p += part.length; });
    const exifHeader = enc.encode('Exif\0\0');
    const app1 = new Uint8Array(4 + exifHeader.length + out.length);
    app1[0] = 0xFF; app1[1] = 0xE1; const len = exifHeader.length + out.length + 2; app1[2] = (len >> 8) & 255; app1[3] = len & 255; app1.set(exifHeader, 4); app1.set(out, 4 + exifHeader.length);
    return app1;
  }
  function rebuildJpeg(bytes, fields, gps, width, height) {
    bytes = bytesToUi8(bytes);
    if (!bytes.length || bytes[0] !== 0xFF || bytes[1] !== 0xD8) throw new Error('不是有效 JPEG');
    const chunks = [];
    chunks.push(bytes.subarray(0, 2));
    const app1 = buildApp1(fields, gps, width, height);
    chunks.push(app1);
    let i = 2, inserted = false;
    while (i + 1 < bytes.length) {
      if (bytes[i] !== 0xFF) { i++; continue; }
      const m = bytes[i + 1];
      if (m === 0xDA) { chunks.push(bytes.subarray(i)); break; }
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { chunks.push(bytes.subarray(i, i + 2)); i += 2; continue; }
      if (i + 4 > bytes.length) break;
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      const end = i + 2 + len;
      if (end > bytes.length) throw new Error('JPEG 数据损坏');
      const drop = (m === 0xE1 && len >= 8 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66)
        || m === 0xE2 || m === 0xED || m === 0xFE; // 旧 APP1 / ICC APP2 / IPTC APP13 / COM 一律剥离
      if (!drop) chunks.push(bytes.subarray(i, end));
      i = end;
    }
    let total = chunks.reduce((n, c) => n + c.length, 0); const out = new Uint8Array(total); let p = 0;
    chunks.forEach(c => { out.set(c, p); p += c.length; });
    return out;
  }
  function stripJpeg(bytes) {
    bytes = bytesToUi8(bytes);
    if (!bytes.length || bytes[0] !== 0xFF || bytes[1] !== 0xD8) throw new Error('不是有效 JPEG');
    const chunks = [bytes.subarray(0, 2)];
    let i = 2;
    while (i + 1 < bytes.length) {
      if (bytes[i] !== 0xFF) { i++; continue; }
      const m = bytes[i + 1];
      if (m === 0xDA) { chunks.push(bytes.subarray(i)); break; }
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { chunks.push(bytes.subarray(i, i + 2)); i += 2; continue; }
      if (i + 4 > bytes.length) break;
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      const end = i + 2 + len;
      if (end > bytes.length) throw new Error('JPEG 数据损坏');
      const drop = m === 0xE1 || m === 0xE2 || m === 0xED || m === 0xFE;
      if (!drop) chunks.push(bytes.subarray(i, end));
      i = end;
    }
    let total = chunks.reduce((n, c) => n + c.length, 0); const out = new Uint8Array(total); let p = 0;
    chunks.forEach(c => { out.set(c, p); p += c.length; });
    return out;
  }
  function buildJpegWithExif(bytes, opts) {
    const fields = opts && opts.fields ? Object.assign({}, opts.fields) : {};
    const includeGps = Boolean(opts && opts.includeGps && opts.gps);
    return rebuildJpeg(bytes, fields, includeGps ? opts.gps : null, opts.width || 1, opts.height || 1);
  }
  window.ONER_EXIF = { parseJpeg, parseTiff, buildJpegWithExif, rebuildJpeg, stripJpeg };
})();
