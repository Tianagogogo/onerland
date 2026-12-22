// 链接存图已下线：保留显式 404，避免被 Pages SPA 回退成首页。
export async function onRequest() {
  return new Response(JSON.stringify({ ok: false, error: '链接存图已下线' }), {
    status: 404,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}
