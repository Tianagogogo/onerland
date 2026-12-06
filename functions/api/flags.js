// Cloudflare Pages Function: /api/flags
// 应急开关：收到投诉或需要临时下架某板块时，改环境变量即可，无需改代码。
//
// 环境变量（Pages → Settings → Variables and secrets）：
//   ONERLAND_FLAGS  JSON 字符串，缺省全开。
//   例：{"chant": false}            只关应援词
//       {"media": false, "chant": false}  关物料库与应援词
//       {"audio": false}            只关音频/跟练播放器
//
// 任何解析失败都按「全开」处理，避免误把站点锁死。

const ALL_ON = { media: true, chant: true, audio: true };

export async function onRequestGet(context) {
  const env = (context && context.env) || {};
  const flags = Object.assign({}, ALL_ON);
  try {
    const raw = env.ONERLAND_FLAGS;
    if (raw && String(raw).trim()) {
      const parsed = JSON.parse(String(raw));
      if (parsed && typeof parsed === 'object') {
        ['media', 'chant', 'audio'].forEach((k) => {
          if (typeof parsed[k] === 'boolean') flags[k] = parsed[k];
        });
      }
    }
  } catch (e) {
    // 解析失败：保持全开
  }
  return new Response(JSON.stringify({ ok: true, flags }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
    },
  });
}
