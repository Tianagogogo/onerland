// ONERLAND · 开源项目、字体、音乐与数据来源署名数据（指南 v2 与访客旧指南共用）
// 版权与许可归原作者 / 提供方所有；修改清单时只改此文件。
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
window.ONERLAND_OSS_CREDITS = OSS_CREDITS;
