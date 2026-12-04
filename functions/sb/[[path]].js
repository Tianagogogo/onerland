export async function onRequest(context) {
  const url = new URL(context.request.url);
  const targetPath = url.pathname.replace(/^\/sb/, '');
  const targetUrl = `https://xtgkepaqikpzvmpkoxsa.supabase.co${targetPath}${url.search}`;

  const headers = new Headers(context.request.headers);
  headers.set('Host', 'xtgkepaqikpzvmpkoxsa.supabase.co');
  headers.delete('cf-connecting-ip');
  headers.delete('cf-ipcountry');
  headers.delete('cf-ray');
  headers.delete('cf-visitor');

  const init = {
    method: context.request.method,
    headers,
  };
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    init.body = context.request.body;
  }

  const resp = await fetch(targetUrl, init);
  const newHeaders = new Headers(resp.headers);
  newHeaders.set('Access-Control-Allow-Origin', '*');

  // P3.2 低成本观测：监控 402 配额超限，仅记录路径与方法（不记录任何用户隐私/Token）
  if (resp.status === 402) {
    newHeaders.set('X-Onerland-Quota-Alert', '402');
    console.warn(JSON.stringify({
      tag: 'ONERLAND_402',
      status: 402,
      method: context.request.method,
      path: targetPath
    }));
  }

  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: newHeaders,
  });
}
