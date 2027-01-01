// P1-01 临时门卫：仓库根目录仍直接发布，但除公开白名单内的静态文件外，
// 任何仓库内部文件路径在进入静态资源之前一律返回 404。
// 公开白名单唯一来源：security/PAGES_PUBLIC_FILES.txt。
import publicManifest from '../security/PAGES_PUBLIC_FILES.txt';

const PUBLIC_FILES = new Set(
  String(publicManifest || '')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean)
);

const FUNCTION_PREFIXES = ['/api', '/sb', '/umami'];

const INTERNAL_PREFIXES = new Set([
  '.cursor',
  '.github',
  '.trae',
  '.wrangler',
  'android-shell',
  'dist',
  'functions',
  'scripts',
  'security',
  'sql',
  'supabase',
]);

function notFound() {
  return new Response('Not Found', {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function normalizePathname(rawPathname) {
  if (typeof rawPathname !== 'string' || !rawPathname.startsWith('/')) return null;

  let decoded = rawPathname;
  for (let i = 0; i < 5; i += 1) {
    if (!/%[0-9a-f]{2}/i.test(decoded)) break;
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return null;
    }
  }
  if (/%[0-9a-f]{2}/i.test(decoded)) return null;
  if (/[\u0000-\u001f\u007f]/.test(decoded)) return null;

  decoded = decoded.replace(/\\/g, '/');
  if (!decoded.startsWith('/')) return null;

  const trailingSlash = decoded.endsWith('/');
  const stack = [];
  for (const segment of decoded.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') return null;
    stack.push(segment);
  }

  const path = `/${stack.join('/')}`;
  return {
    path,
    isDirectory: trailingSlash || path === '/',
  };
}

function isFunctionRoute(pathname) {
  const lower = pathname.toLowerCase();
  return FUNCTION_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`));
}

function isAllowedPublicPath(pathname, isDirectory) {
  const relative = pathname.slice(1).toLowerCase();
  if (!relative) return true;

  if (!isDirectory && PUBLIC_FILES.has(relative)) return true;
  if (PUBLIC_FILES.has(`${relative}/index.html`)) return true;
  return false;
}

function isBlockedInternalPath(pathname) {
  const relative = pathname.slice(1).toLowerCase();
  if (!relative) return false;

  const segments = relative.split('/');
  const first = segments[0];
  if (first.startsWith('.') || first.startsWith('_')) return true;
  if (INTERNAL_PREFIXES.has(first)) return true;

  // 所有未列入白名单的文件形态路径（含扩展名）一律拦截；
  // 没有扩展名的未知路径保留给 Pages 的 SPA 回退，避免误伤 /ml123 等站内路由。
  const last = segments[segments.length - 1] || '';
  if (last.includes('.')) return true;

  return false;
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const normalized = normalizePathname(url.pathname);
  if (!normalized) return notFound();

  const { path, isDirectory } = normalized;
  if (isFunctionRoute(path)) return context.next();
  if (isAllowedPublicPath(path, isDirectory)) return context.next();
  if (isBlockedInternalPath(path)) return notFound();

  return context.next();
}
