/* ===== 064 第6项：全站 UI emoji → 统一线性 SVG 图标（仅样式层，不改数据） ===== */
(function () {
  'use strict';
  const S = (inner) => '<svg class="ol-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + inner + '</svg>';
  const IC = {
    '🤖': S('<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 17h6"/>'),
    '🔮': S('<circle cx="12" cy="11" r="6"/><path d="M12 21h.01M5 21h14M12 2v1"/>'),
    '🎒': S('<path d="M6 9a6 6 0 0 1 12 0v11H6Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2M6 14h12"/>'),
    '🗓': S('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>'),
    '📅': S('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>'),
    '↗': S('<path d="M7 17 17 7M9 7h8v8"/>'),
    '⚡': S('<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>'),
    '🎟': S('<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4Z"/><path d="M14 6v2M14 11v2M14 16v2"/>'),
    '🎫': S('<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4Z"/><path d="M14 6v2M14 11v2M14 16v2"/>'),
    '🌤': S('<circle cx="9" cy="9" r="3"/><path d="M9 3v1M3 9h1M4.8 4.8l.7.7M13.2 4.8l-.7.7"/><path d="M8 19a3 3 0 0 1 0-6 4 4 0 0 1 7.5 1A2.5 2.5 0 1 1 16 19Z"/>'),
    '☀': S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>'),
    '📍': S('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>'),
    '📋': S('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
    '💺': S('<path d="M7 4h3v9H7Z"/><path d="M10 9h4a2 2 0 0 1 2 2v4H10Z"/><path d="M8 18v2M15 18v2"/>'),
    '🔭': S('<path d="m4 15 11-9 3 4-11 9Z"/><path d="m14 8 3-2M8 17l-2 3M12 19h6"/>'),
    '🚇': S('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8 21l1.5-4M16 21l-1.5-4M8 13h.01M16 13h.01"/>'),
    '🚄': S('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8 21l1.5-4M16 21l-1.5-4M8 13h.01M16 13h.01"/>'),
    '🍜': S('<path d="M4 4v16M9 4v8M5 12h4a2 2 0 0 0 2-2V4M15 4v7a2 2 0 0 0 2 2h2V4M15 13v7"/>'),
    '🛡': S('<path d="M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6Z"/><path d="m8.5 12 2.2 2.2 4.8-4.8"/>'),
    '🤝': S('<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20v-3a4 4 0 0 1 4-4h2M21 20v-3a4 4 0 0 0-4-4h-2M9 13l3 3 3-3"/>'),
    '📣': S('<path d="m3 11 15-6v14L3 13Z"/><path d="M6 14v5a2 2 0 0 0 4 0v-4M21 9v6"/>'),
    '💿': S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'),
    '🎯': S('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>'),
    '🎬': S('<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M7 3l3 3M13 3l3 3M17 3l3 3"/>'),
    '📺': S('<rect x="3" y="5" width="18" height="13" rx="2"/><path d="M8 21h8M12 18v3M8 3l4 3 4-3"/>'),
    '🖼': S('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 16-5-5-8 8"/>'),
    '🏷': S('<path d="M3 12V4h8l10 10-8 8Z"/><circle cx="8" cy="8" r="1.5"/>'),
    '⬇': S('<path d="M12 4v15M6 13l6 6 6-6"/>'),
    '📝': S('<path d="M4 20h4L20 8l-4-4L4 16Z"/><path d="m14 6 4 4"/>'),
    '⬜': S('<rect x="4" y="4" width="16" height="16" rx="3"/>'),
    '🎵': S('<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>'),
    '📷': S('<path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>'),
    '🗺': S('<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15M15 6v15"/>'),
    '✈': S('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),
    '🙈': S('<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10 10 0 0 1 12 5c5 0 8.5 4.2 9.5 7a12 12 0 0 1-2.5 3.6M6.6 6.7A14 14 0 0 0 2.5 12c1 2.8 4.5 7 9.5 7 1.3 0 2.5-.2 3.6-.7"/>'),
    '📖': S('<path d="M12 6c-2-2-5-2-8-1v14c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1Z"/><path d="M12 6v14"/>'),
    '🏛': S('<path d="M3 9 12 4l9 5M4 10h16M6 10v7M10 10v7M14 10v7M18 10v7M3 20h18"/>'),
    '📴': S('<path d="M12 3v9"/><path d="M7 6.5a8 8 0 1 0 10 0"/>'),
    '👈': S('<path d="m15 6-6 6 6 6"/>'),
    '👉': S('<path d="m9 6 6 6-6 6"/>'),
    '💖': S('<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/>'),
    '⚙': S('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>'),
    '✨': S('<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="m19 16 .7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z"/>'),
    '❄': S('<path d="M12 2v20M4 6l16 12M20 6 4 18M9 4l3 3 3-3M9 20l3-3 3 3"/>'),
    '⏳': S('<path d="M6 3h12M6 21h12M7 3c0 4 2 6 5 8 3-2 5-4 5-8M7 21c0-4 2-6 5-8 3 2 5 4 5 8"/>'),
    '🐟': S('<path d="M3 12c4-5 9-5 13 0-4 5-9 5-13 0Z"/><path d="m16 12 5-3v6Z"/>'),
    '🧰': S('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/>')
    ,'✉': S('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>')
    ,'👤': S('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')
    ,'❓': S('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-.9.7-1.7 1.2-1.7 2.2M12 17h.01"/>')
    ,'🛠': S('<path d="m14.7 6.3 3 3a4 4 0 0 1-5 5l-6.4 6.4a1.8 1.8 0 0 1-2.5-2.5l6.4-6.4a4 4 0 0 1 5-5Z"/>')
    ,'💬': S('<path d="M4 5h16v11H9l-5 4Z"/><path d="M8 9h8M8 12h5"/>')
    ,'🆕': S('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>')
    ,'📲': S('<rect x="6" y="2" width="11" height="20" rx="2"/><path d="M10 18h3M16 8h5M18 6l2 2-2 2"/>')
    ,'🔄': S('<path d="M20 11a8 8 0 0 0-14.3-4M4 4v4h4M4 13a8 8 0 0 0 14.3 4M20 20v-4h-4"/>')
    ,'💡': S('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>')
    ,'🔍': S('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>')
    ,'📱': S('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/>')
    ,'❔': S('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-.9.7-1.7 1.2-1.7 2.2M12 17h.01"/>'),
    '🔥': S('<path d="M12 3c1 3 4 4.5 4 8.5a4 4 0 0 1-8 0c0-1.2.5-2.2 1.2-3.2.5 1.2 1.3 1.8 2 2.2-.2-2.6-.2-5.2.8-7.5Z"/><path d="M6 17a7 7 0 0 0 12 0"/>'),
    '🎤': S('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>')
  };

  /* ===== 全站补全：覆盖页面 / JS 中剩余的全部 UI emoji（统一线性 SVG） ===== */
  const MORE = {
    check: S('<path d="m5 12 4 4 10-10"/>'),
    checkSquare: S('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>'),
    x: S('<path d="M6 6l12 12M18 6 6 18"/>'),
    alert: S('<path d="M12 4 3 20h18Z"/><path d="M12 9v5M12 17h.01"/>'),
    plus: S('<path d="M12 5v14M5 12h14"/>'),
    arrowUp: S('<path d="M12 20V4M6 10l6-6 6 6"/>'),
    arrowDown: S('<path d="M12 4v16M6 14l6 6 6-6"/>'),
    arrowUpRight: S('<path d="M7 17 17 7M9 7h8v8"/>'),
    shuffle: S('<path d="M4 7h3l10 10h3M17 7h3v3M4 17h3l2-2M20 17v-3"/>'),
    edit: S('<path d="M4 20h4L20 8l-4-4L4 16Z"/><path d="m14 6 4 4"/>'),
    link: S('<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1"/>'),
    trash: S('<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
    lock: S('<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
    lockOpen: S('<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2.6"/>'),
    key: S('<circle cx="7" cy="15" r="3"/><path d="m9.5 12.5 8-8M15 7l2 2M13 9l2 2"/>'),
    cloud: S('<path d="M7 18a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1A3.5 3.5 0 1 1 18 18Z"/>'),
    cloudRain: S('<path d="M7 15a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1A3.5 3.5 0 1 1 18 15Z"/><path d="m8 19-1 2M12 19l-1 2M16 19l-1 2"/>'),
    cloudSnow: S('<path d="M7 15a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1A3.5 3.5 0 1 1 18 15Z"/><path d="M8 19h.01M12 21h.01M16 19h.01M12 18v3M10 19l4 2M14 19l-4 2"/>'),
    cloudSun: S('<circle cx="8" cy="7" r="3"/><path d="M8 2v1M3 7h1M4.5 3.5l.7.7M11.5 3.5l-.7.7"/><path d="M8 19a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1A3.5 3.5 0 1 1 18 19Z"/>'),
    fog: S('<path d="M4 7h10a2 2 0 1 0-2-2M4 12h14a2 2 0 1 1-2 2M4 17h8"/>'),
    globe: S('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    signal: S('<path d="M5 19v-4M9.5 19v-8M14 19V7M18.5 19V4"/>'),
    volumeOn: S('<path d="M4 9v6h4l5 4V5L8 9Z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
    volumeOff: S('<path d="M4 9v6h4l5 4V5L8 9Z"/><path d="m16 9 5 5M21 9l-5 5"/>'),
    headphone: S('<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="7" rx="2"/><rect x="17" y="13" width="4" height="7" rx="2"/>'),
    film: S('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>'),
    palette: S('<path d="M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 0-4H12a2 2 0 0 1 0-4h3a6 6 0 0 0-3-10Z"/><circle cx="7.5" cy="10" r=".8"/><circle cx="10" cy="6.5" r=".8"/><circle cx="14" cy="6.5" r=".8"/>'),
    folder: S('<path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>'),
    folderOpen: S('<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2H3Z"/><path d="M3 9h18l-2 10H5Z"/>'),
    file: S('<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>'),
    book: S('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z"/><path d="M8 20a3 3 0 0 1-3-3M9 8h6"/>'),
    books: S('<path d="M4 5h5v15H4ZM10 4h5v16h-5ZM16 6h4v13h-4Z"/>'),
    chart: S('<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-8"/>'),
    chartUp: S('<path d="M4 20V4M4 20h16"/><path d="m7 15 4-4 3 3 4-6M14 8h4v4"/>'),
    receipt: S('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6M9 12h6M9 16h4"/>'),
    mailIn: S('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6M14 17l3 3 3-3M17 14v6"/>'),
    mailOut: S('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6M14 13v6M11 16l3-3 3 3"/>'),
    mailbox: S('<path d="M4 20V9h6v11M10 9h4a3 3 0 0 1 3 3v8M3 20h18M7 5h6v4H7Z"/>'),
    mailboxOpen: S('<path d="M4 20V10h7v10M11 10h4a3 3 0 0 1 3 3v7M3 20h18M7 6h7v4H7Z"/><path d="m17 8-2-3"/>'),
    postbox: S('<rect x="5" y="5" width="14" height="15" rx="3"/><path d="M8 9h8M12 5V3M8 20v1M16 20v1"/>'),
    heart: S('<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/>'),
    star: S('<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>'),
    eye: S('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>'),
    wave: S('<path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12l1.5-1.2a1.5 1.5 0 0 1 2.2 2L16 18a6 6 0 0 1-4.5 2H10a6 6 0 0 1-4.5-2L3 15.5a1.5 1.5 0 0 1 2.2-2L7 15"/>'),
    hand: S('<path d="M8 12V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a6 6 0 0 1-5.2-3L3 14.5a1.5 1.5 0 0 1 2.6-1.5L8 16"/>'),
    thumbsUp: S('<path d="M7 10v10H4V10ZM7 10l4-7a2 2 0 0 1 3 1.5V9h4a2 2 0 0 1 2 2.3l-1 6.2A2 2 0 0 1 17 19H7"/>'),
    cry: S('<circle cx="12" cy="12" r="9"/><path d="M8.5 10h.01M15.5 10h.01M9 16c1.8-1.5 4.2-1.5 6 0M8 13l-1 2M16 13l1 2"/>'),
    neutral: S('<circle cx="12" cy="12" r="9"/><path d="M8.5 10h.01M15.5 10h.01M9 15h6"/>'),
    meditate: S('<circle cx="12" cy="5" r="2"/><path d="M5 18c2-3 5-4 7-4s5 1 7 4M8 11l4-2 4 2M12 9v5"/>'),
    pray: S('<path d="M8 20 12 4l4 16M9 14h6M10 10h4"/>'),
    briefcase: S('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>'),
    money: S('<path d="M12 3v18M8 7c0-2 8-2 8 0s-8 2-8 4 8 2 8 0M8 15c0 2 8 2 8 0"/>'),
    save: S('<path d="M5 3h12l3 3v15H4V4Z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>'),
    compass: S('<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>'),
    car: S('<path d="M4 16V9l2-5h12l2 5v7M4 12h16M6 16v3M18 16v3"/><circle cx="7" cy="16" r="1.5"/><circle cx="17" cy="16" r="1.5"/>'),
    truck: S('<path d="M3 6h11v11H3ZM14 9h4l3 4v4h-7Z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'),
    rocket: S('<path d="M12 3c3 2 5 5 5 9l-5 4-5-4c0-4 2-7 5-9Z"/><path d="m9 16-2 4M15 16l2 4M12 15v3"/><circle cx="12" cy="9" r="1.5"/>'),
    home: S('<path d="M3 11 12 4l9 7M5 10v10h14V10M9 20v-6h6v6"/>'),
    stadium: S('<path d="M3 16c3-2 6-3 9-3s6 1 9 3M5 16V9a7 3 0 0 1 14 0v7M5 12h14"/>'),
    hotel: S('<path d="M4 20V5h16v15M8 9h2M14 9h2M8 13h2M14 13h2M10 20v-4h4v4"/>'),
    landscape: S('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="1.5"/><path d="m4 17 5-5 4 3 3-2 4 4"/>'),
    medal: S('<circle cx="12" cy="9" r="4"/><path d="m9 12-2 6 5-2 5 2-2-6"/>'),
    lantern: S('<path d="M9 4h6M8 7h8l1 6a5 5 0 0 1-10 0ZM12 4V2M12 19v3M9 20h6"/>'),
    luggage: S('<rect x="6" y="7" width="12" height="13" rx="2"/><path d="M9 7V4h6v3M9 20v2M15 20v2M9 12v4M15 12v4"/>'),
    leftLuggage: S('<rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 10h8M8 14h8M12 6V4"/>'),
    shopping: S('<path d="M5 8h14l-1 12H6ZM9 8V6a3 3 0 0 1 6 0v2"/>'),
    bell: S('<path d="M6 17h12l-1.5-2.5V10a4.5 4.5 0 0 0-9 0v4.5ZM10 20h4M12 4V2"/>'),
    lifebuoy: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6"/>'),
    wrench: S('<path d="M14.5 6.5a4 4 0 0 1-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2-2Z"/>'),
    broom: S('<path d="m14 4 6 6M12 6l6 6M9 9l6 6-4 5-7-7Z"/>'),
    testTube: S('<path d="M9 3h6M10 3v13a3 3 0 0 0 6 0V3M10 11h6"/>'),
    magnet: S('<path d="M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4Z"/>'),
    puzzle: S('<path d="M4 9h5a2 2 0 1 1 2-2v5h5a2 2 0 1 1 0 4h-5v4a2 2 0 1 1-4 0v-4H4Z"/>'),
    bricks: S('<path d="M3 7h18v10H3ZM3 12h18M9 7v5M15 12v5"/>'),
    teddy: S('<circle cx="12" cy="14" r="6"/><circle cx="7" cy="7" r="2"/><circle cx="17" cy="7" r="2"/><circle cx="10" cy="13" r=".8"/><circle cx="14" cy="13" r=".8"/><path d="M10 17h4"/>'),
    scarf: S('<path d="M7 4c3-1 7-1 10 0v4c-3 1-7 1-10 0ZM10 9v11l2-2 2 2V9"/>'),
    flower: S('<circle cx="12" cy="12" r="2"/><path d="M12 3a3 3 0 0 1 3 4 3 3 0 0 1 3 4 3 3 0 0 1-3 4 3 3 0 0 1-3 4 3 3 0 0 1-3-4 3 3 0 0 1-3-4 3 3 0 0 1 3-4 3 3 0 0 1 3-4Z"/>'),
    clover: S('<path d="M12 12c-4 0-6-2-6-4a3 3 0 0 1 6 0c0-2 2-4 4-4a3 3 0 0 1 0 6c2 0 4 2 4 4a3 3 0 0 1-6 0c0 2-2 4-4 4a3 3 0 0 1 0-6ZM12 12v9"/>'),
    bamboo: S('<path d="M8 21V4M16 21V4M8 8h8M8 13h8M8 18h8M5 6c2-2 4-2 6 0M13 6c2-2 4-2 6 0"/>'),
    windChime: S('<path d="M6 5h12M8 5v4a4 4 0 0 0 8 0V5M12 13v6M10 21h4"/>'),
    wood: S('<rect x="5" y="8" width="14" height="9" rx="2"/><path d="M9 8v9M15 8v9"/>'),
    window: S('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v16M4 12h16"/>'),
    monitor: S('<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'),
    laptop: S('<rect x="5" y="4" width="14" height="12" rx="2"/><path d="M3 20h18l-1-4H4Z"/>'),
    printer: S('<path d="M7 8V4h10v4M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7Z"/>'),
    phone: S('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 18h4"/>'),
    cake: S('<path d="M4 21h16M6 21v-7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7M9 12V8M12 12V7M15 12V8"/><path d="M9 8c0-1 1-1 1-2M12 7c0-1 1-1 1-2M15 8c0-1 1-1 1-2"/>'),
    gift: S('<rect x="4" y="9" width="16" height="12" rx="2"/><path d="M3 9h18M12 9v12M8 9c-2 0-3-1-3-2s2-2 3-1l4 3M16 9c2 0 3-1 3-2s-2-2-3-1l-4 3"/>'),
    party: S('<path d="m4 20 5-14 9 9Z"/><path d="M14 4v3M18 6l-2 2M20 11h-3"/>'),
    confetti: S('<path d="m4 20 5-14 9 9Z"/><path d="M13 4h.01M17 7h.01M19 12h.01M7 5h.01"/>'),
    fireworks: S('<path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.5 5.5l3 3M15.5 15.5l3 3M18.5 5.5l-3 3M8.5 15.5l-3 3"/><circle cx="12" cy="12" r="2"/>'),
    card: S('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 8h6M9 12l3 3 3-3M12 15v3"/>'),
    statusDot: S('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>'),
    coffee: S('<path d="M4 8h13v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4ZM17 10h2a2 2 0 0 1 0 4h-2M6 21h10"/>'),
    bowl: S('<path d="M4 12h16a8 8 0 0 1-16 0ZM8 21h8M9 8c0-1 1-2 3-2s3 1 3 2"/>'),
    apple: S('<path d="M12 8c-4-1-7 2-6 6 1 4 3 6 6 6s5-2 6-6c1-4-2-7-6-6ZM12 8c0-2 1-4 3-4"/>'),
    melon: S('<path d="M4 15a8 8 0 0 1 8-8h8a8 8 0 0 1-8 8ZM7 13l2 2M11 11l2 2M15 9l2 2"/>'),
    candy: S('<circle cx="12" cy="12" r="4"/><path d="m8 12-4-3v6ZM16 12l4-3v6ZM12 8l-2-3M12 16l2 3"/>'),
    turtle: S('<circle cx="10" cy="12" r="5"/><path d="M15 10h4l2 3-3 2M7 17l-2 3M12 17l1 3"/>'),
    bug: S('<rect x="8" y="8" width="8" height="11" rx="4"/><path d="M12 8V5M6 11H3M21 11h-3M6 16H3M21 16h-3M8 6 6 4M16 6l2-2M9 19l-2 2M15 19l2 2"/>'),
    egg: S('<path d="M12 3c4 0 7 6 7 11a7 7 0 0 1-14 0c0-5 3-11 7-11Z"/>'),
    leaf: S('<path d="M20 4C10 4 4 9 4 16c0 2 1 4 3 4 7 0 13-6 13-16Z"/><path d="m5 19 9-9"/>'),
    bubble: S('<circle cx="9" cy="11" r="4"/><circle cx="16" cy="7" r="2"/><circle cx="16" cy="15" r="3"/>'),
    scissors: S('<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><path d="M8 8l12 12M8 16 20 4"/>'),
    ban: S('<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>'),
    tent: S('<path d="M3 20 12 4l9 16ZM12 4v16M8 20l4-7 4 7"/>'),
    inbox: S('<path d="M4 12V5h16v7l-2 8H6ZM4 12h5l1 3h4l1-3h5"/>'),
    basket: S('<path d="M4 10h16l-2 10H6ZM7 10l2-6M12 10V4M17 10l-2-6M8 14h8"/>'),
    clock: S('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    tree: S('<path d="M12 3 6 11h4l-3 5h10l-3-5h4ZM12 16v5M9 21h6"/>'),
    bandage: S('<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)"/><path d="m9 9 6 6"/>'),
    droplet: S('<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11Z"/>'),
    slot: S('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h.01M12 9h.01M16 9h.01M8 15h8"/>'),
    clamp: S('<path d="M5 6h14v5H5ZM7 11v8M17 11v8M9 15h6"/>'),
    explosion: S('<path d="m12 3 1.5 5L18 6l-2 4 5 2-5 2 2 4-4.5-2L12 21l-1.5-5L6 18l2-4-5-2 5-2-2-4 4.5 2Z"/>'),
    numbers: S('<path d="M5 5h4v14H5ZM15 5h4v14h-4Z"/>'),
    bag: S('<path d="M5 8h14l1 12H4ZM8 8V6a4 4 0 0 1 8 0v2"/>'),
    chili: S('<path d="M14 5c3 0 5 2 5 5-1 5-5 9-10 9-2 0-3-1-3-3 0-5 3-8 8-11Z"/><path d="M14 5c0-2 2-3 4-2"/>'),
    shush: S('<circle cx="12" cy="12" r="9"/><path d="M8.5 10h.01M15.5 10h.01M9 16h6M12 13v-2"/>'),
    pin: S('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>'),
    search: S('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
    refresh: S('<path d="M20 11a8 8 0 0 0-14.3-4M4 4v4h4M4 13a8 8 0 0 0 14.3 4M20 20v-4h-4"/>'),
    music: S('<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>'),
    camera: S('<path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>'),
    disc: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'),
    food: S('<path d="M4 5v16M9 5v8M5 13h4a2 2 0 0 0 2-2V5M15 5v7a2 2 0 0 0 2 2h2V5M15 14v7"/>'),
    sparkle: S('<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="m19 16 .7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z"/>'),
    heartOutline: S('<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/>')
  };

  const ALIASES = {
    '✅':'check', '✓':'check', '✔':'check', '☑':'checkSquare',
    '❌':'x', '✕':'x', '✖':'x', '❗':'alert', '⚠':'alert',
    '➕':'plus', '⬆':'arrowUp', '⬇':'arrowDown', '↗':'arrowUpRight',
    '🔀':'shuffle', '✏':'edit', '✍':'edit', '✎':'edit',
    '🔗':'link', '🗑':'trash', '🔒':'lock', '🔐':'lock', '🔓':'lockOpen', '🔑':'key',
    '☁':'cloud', '🌧':'cloudRain', '🌦':'cloudSun', '⛈':'cloudRain', '⛅':'cloudSun',
    '🌫':'fog', '❄':'cloudSnow', '🌐':'globe', '📡':'signal', '🔊':'volumeOn', '🔇':'volumeOff',
    '🎧':'headphone', '🎵':'music', '🎶':'music', '💿':'disc', '📀':'disc', '🎞':'film',
    '🎨':'palette', '📁':'folder', '📂':'folderOpen', '📄':'file', '📕':'book', '📚':'books',
    '📊':'chart', '📈':'chartUp', '🧾':'receipt', '✉':'mailIn', '📨':'mailIn', '📤':'mailOut',
    '📫':'mailbox', '📬':'mailbox', '📭':'mailboxOpen', '📮':'postbox', '📬':'mailbox',
    '💌':'mailIn', '♥':'heart', '♡':'heartOutline', '💖':'heart', '💫':'sparkle', '✦':'sparkle',
    '✧':'sparkle', '★':'star', '☆':'star', '⭐':'star', '✩':'star', '✪':'star', '✫':'star',
    '✬':'star', '✭':'star', '✮':'star', '✯':'star', '✰':'star', '👁':'eye', '👀':'eye',
    '👋':'wave', '🙋':'wave', '🖐':'hand', '👆':'hand', '👍':'thumbsUp', '🙏':'pray',
    '😭':'cry', '😐':'neutral', '🤫':'shush', '🧘':'meditate', '👤':'user',
    '💼':'briefcase', '💰':'money', '💸':'money', '💾':'save', '🧭':'compass',
    '🚗':'car', '🚕':'car', '🚚':'truck', '🚀':'rocket', '🏠':'home', '🏟':'stadium',
    '🏨':'hotel', '🏞':'landscape', '🏅':'medal', '🏮':'lantern', '🧳':'luggage', '🛅':'leftLuggage',
    '🛍':'shopping', '🛎':'bell', '🛟':'lifebuoy', '🔧':'wrench', '🧹':'broom', '🧪':'testTube',
    '🧲':'magnet', '🧩':'puzzle', '🧱':'bricks', '🧸':'teddy', '🧣':'scarf',
    '🌸':'flower', '🍀':'clover', '🎋':'bamboo', '🎐':'windChime', '🪵':'wood', '🪟':'window',
    '🖥':'monitor', '💻':'laptop', '🖨':'printer', '☎':'phone', '📱':'phone', '📲':'phone',
    '🎂':'cake', '🎄':'tree', '🎁':'gift', '🎉':'party', '🎊':'confetti', '🎆':'fireworks',
    '🃏':'card', '🟢':'statusDot', '🔴':'statusDot', '⚪':'statusDot', '☕':'coffee',
    '🍽':'food', '🍚':'bowl', '🍎':'apple', '🍈':'melon', '🍬':'candy',
    '🐢':'turtle', '🐞':'bug', '🥚':'egg', '🌿':'leaf', '🫧':'bubble', '✂':'scissors',
    '🚫':'ban', '🎪':'tent', '📥':'inbox', '🧺':'basket', '🕒':'clock', '🕰':'clock',
    '🩹':'bandage', '💧':'droplet', '🎰':'slot', '🗜':'clamp', '💥':'explosion', '🔢':'numbers',
    '👜':'bag', '🌶':'chili', '🙈':'eye', '🔭':'eye', '🔌':'signal', '📦':'inbox',
    '📌':'pin', '📍':'pin', '🔍':'search', '🔎':'search', '🔄':'refresh', '🔁':'refresh',
    '🔃':'refresh', '🎤':'headphone', '📷':'camera', '📸':'camera', '📺':'monitor',
    '🖼':'landscape', '🗓':'cake', '📅':'cake', '🕐':'clock'
  };
  Object.keys(ALIASES).forEach(function (k) {
    if (!IC[k]) IC[k] = MORE[ALIASES[k]] || IC[ALIASES[k]] || MORE.sparkle;
  });
  /* 兜底：扫描到未列出的 pictograph 时也不再保留 emoji 字符，改用通用线性闪光图标 */
  const FALLBACK_ICON = MORE.sparkle;

  const KEYS = [];
  Object.keys(IC).forEach(function (k) {
    KEYS.push(k);
    if (k.length === 1 || k.length === 2) KEYS.push(k + '\uFE0F');
  });
  KEYS.sort(function (a, b) { return b.length - a.length; });
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  const RE = new RegExp(KEYS.map(escRe).join('|') + '|\\p{Extended_Pictographic}[\\uFE0F\\u200D\\p{Extended_Pictographic}]*', 'gu');
  function svgFor(tok) {
    return IC[tok] || IC[tok.replace(/\uFE0F/g, '')] || '';
  }
  const SKIP = 'script,style,noscript,textarea,input,select,svg,.sr-only,.visually-hidden,[data-keep-emoji]';
  const EMOJI_STRIP = /\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*/gu;
  let queued = false;
  function scan() {
    queued = false;
    const roots = [document.body];
    roots.forEach(function (root) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const targets = [];
      let n;
      while ((n = walker.nextNode())) {
        if (!n.nodeValue) continue;
        RE.lastIndex = 0;
        if (!RE.test(n.nodeValue)) continue;
        const p = n.parentElement;
        if (!p) continue;
        const isDataTitle = !!p.closest('.daily-title,.daily-card-title');
        const isStripOnly = !!p.closest('option,.sr-only,.visually-hidden');
        if (!isDataTitle && !isStripOnly && p.closest(SKIP)) continue;
        targets.push(n);
      }
      targets.forEach(function (node) {
        try {
          const text = node.nodeValue;
          const pe = node.parentElement;
          if (pe && (pe.closest('.daily-title,.daily-card-title') || pe.closest('option,.sr-only,.visually-hidden'))) {
            node.nodeValue = text.replace(EMOJI_STRIP, '').replace(/[ \t]{2,}/g, ' ').trim();
            return;
          }
          const frag = document.createDocumentFragment();
          let last = 0, m;
          RE.lastIndex = 0;
          while ((m = RE.exec(text))) {
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            const svg = svgFor(m[0]) || FALLBACK_ICON;
            const span = document.createElement('span');
            span.className = 'ol-ico-wrap';
            span.innerHTML = svg;
            if (span.firstChild) frag.appendChild(span.firstChild);
            last = m.index + m[0].length;
            if (m[0].length === 0) RE.lastIndex++;
          }
          if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
          if (node.parentNode) node.parentNode.replaceChild(frag, node);
        } catch (e) {}
      });
    });
    clampFonts();
  }
  function clampFonts() {
    const roots = [document.body];
    roots.forEach(function (root) {
      root.querySelectorAll('*').forEach(function (el) {
        if (!el.textContent || !el.textContent.trim()) return;
        if (el.closest('svg, .sr-only, .visually-hidden')) return;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs > 0 && fs < 12) el.style.setProperty('font-size', '12px', 'important');
      });
    });
  }
  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(scan, 30);
  }
  function cleanPlaceholders() {
    document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(function (el) {
      const raw = el.getAttribute('placeholder') || '';
      EMOJI_STRIP.lastIndex = 0;
      if (!raw || !EMOJI_STRIP.test(raw)) { EMOJI_STRIP.lastIndex = 0; return; }
      EMOJI_STRIP.lastIndex = 0;
      el.setAttribute('placeholder', raw.replace(EMOJI_STRIP, '').replace(/^\s+/, ''));
      if ((el.getAttribute('type') || '').toLowerCase() === 'search' || /search/i.test(el.id)) el.classList.add('ol-search-ico');
    });
  }
  function init() {
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    try { cleanPlaceholders(); } catch (e) {}
    try { scan(); } catch (e) {}
    try { clampFonts(); } catch (e) {}
    const origSwitch = window.switchMainTab;
    if (typeof origSwitch === 'function') {
      window.switchMainTab = function () {
        const r = origSwitch.apply(this, arguments);
        setTimeout(scan, 50);
        return r;
      };
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.addEventListener('load', function () { setTimeout(scan, 100); });
})();
