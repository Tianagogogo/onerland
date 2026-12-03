# 站内 OCR 资源

本目录用于避免运行时依赖 jsDelivr，国内网络也能加载 OCR。

- `tesseract.min.js` / `worker.min.js`：tesseract.js 5.1.1（Apache-2.0）
- `core/`：tesseract.js-core 5.1.1 的 LSTM 核心（Apache-2.0）
- `lang/chi_sim.traineddata.gz`、`lang/eng.traineddata.gz`：tesseract.js-data 4.0.0_best_int（Apache-2.0）

更新版本时需同时替换以上文件，并确认 `js/ticket-wallet.js` 中的 `OCR_WORKER_OPTIONS` 路径仍指向本目录。
