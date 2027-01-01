#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(repoRoot, 'dist');

const PUBLIC_ROOT_FILES = [
  '_headers',
  'index.html',
  'manifest.json',
  'robots.txt',
  'sw.js',
  'onerland-snow.js',
  'tour_data.json',
];
const PUBLIC_DIRS = ['css', 'js', 'assets', 'data', 'download', 'tree', 'fancam', 'papaya'];
const PUBLIC_MANIFEST_FILE = 'security/PAGES_PUBLIC_FILES.txt';
const ROOT_FILE_SET = new Set(PUBLIC_ROOT_FILES);
const PUBLIC_DIR_SET = new Set(PUBLIC_DIRS);
const EXCLUDED_FILES = new Set(['assets/ocr/README.md', 'feeds_data.json']);
const REQUIRED_FILES = [
  ...PUBLIC_ROOT_FILES,
  'download/index.html',
  'fancam/index.html',
  'fancam/manifest.webmanifest',
  'fancam/sw.js',
  'papaya/index.html',
  'tree/index.html',
  'assets/ocr/tesseract.min.js',
  'assets/ocr/worker.min.js',
  'assets/ocr/core/tesseract-core-lstm.wasm',
  'assets/ocr/core/tesseract-core-lstm.wasm.js',
  'assets/ocr/core/tesseract-core-simd-lstm.wasm',
  'assets/ocr/core/tesseract-core-simd-lstm.wasm.js',
  'assets/ocr/lang/chi_sim.traineddata.gz',
  'assets/ocr/lang/eng.traineddata.gz',
];
const FORBIDDEN_DIST_FILES = [
  'AGENTS.md',
  'README.md',
  'SECURITY.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.cursorrules',
  '.env.backup.example',
  '.gitignore',
  'package-lock.json',
  'index.html7Slslx',
  'supabase_egress_fix.sql',
  'assets/ocr/README.md',
  'feeds_data.json',
];
const FORBIDDEN_DIST_PREFIXES = [
  'functions/',
  'sql/',
  'supabase/',
  'scripts/',
  'security/',
  '.git/',
  '.github/',
  '.cursor/',
  '.trae/',
  'android-shell/',
];

function fail(message) {
  console.error(`BUILD FAILED: ${message}`);
  process.exit(1);
}

function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function getTrackedFiles() {
  try {
    const output = execFileSync('git', ['-C', repoRoot, 'ls-files', '-z'], {
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
    });
    return output.split('\0').filter(Boolean);
  } catch (error) {
    fail(`无法读取 Git 跟踪文件：${error.message}`);
  }
}

function readPublicManifest() {
  const manifestPath = path.join(repoRoot, ...PUBLIC_MANIFEST_FILE.split('/'));
  let raw;
  try {
    raw = fs.readFileSync(manifestPath, 'utf8');
  } catch (error) {
    fail(`无法读取静态发布清单 ${PUBLIC_MANIFEST_FILE}：${error.message}`);
  }
  if (raw.includes('\r')) {
    fail(`${PUBLIC_MANIFEST_FILE} 必须使用 LF 换行`);
  }
  const lines = raw.endsWith('\n') ? raw.slice(0, -1).split('\n') : raw.split('\n');
  if (lines.length === 1 && lines[0] === '') {
    fail(`${PUBLIC_MANIFEST_FILE} 为空`);
  }

  const entries = [];
  const seen = new Set();
  for (const [index, entry] of lines.entries()) {
    if (!entry) {
      fail(`${PUBLIC_MANIFEST_FILE} 第 ${index + 1} 行为空`);
    }
    const segments = entry.split('/');
    if (
      entry.startsWith('/') ||
      entry.includes('\\') ||
      segments.some((segment) => segment === '' || segment === '.' || segment === '..')
    ) {
      fail(`${PUBLIC_MANIFEST_FILE} 第 ${index + 1} 行路径非法：${entry}`);
    }
    if (seen.has(entry)) {
      fail(`${PUBLIC_MANIFEST_FILE} 存在重复条目：${entry}`);
    }
    if (EXCLUDED_FILES.has(entry)) {
      fail(`${PUBLIC_MANIFEST_FILE} 包含必须排除的文件：${entry}`);
    }
    const slashIndex = entry.indexOf('/');
    const inAllowedScope = ROOT_FILE_SET.has(entry) ||
      (slashIndex !== -1 && PUBLIC_DIR_SET.has(entry.slice(0, slashIndex)));
    if (!inAllowedScope) {
      fail(`${PUBLIC_MANIFEST_FILE} 包含白名单范围外的路径：${entry}`);
    }
    seen.add(entry);
    entries.push(entry);
  }
  return entries;
}

function resolveLocalReference(fromFile, rawReference) {
  let reference = String(rawReference).trim().replace(/&amp;/g, '&');
  if (!reference || reference.startsWith('#') || reference.startsWith('?')) return null;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) return null;

  const rawPath = reference.replace(/[?#].*$/, '');
  if (!rawPath) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    fail(`HTML/资源引用包含无法解码的 URL：${fromFile} -> ${rawReference}`);
  }

  const baseDir = path.posix.dirname(fromFile);
  let resolved = decoded.startsWith('/')
    ? path.posix.normalize(decoded.slice(1))
    : path.posix.normalize(path.posix.join(baseDir, decoded));

  if (resolved === '.') resolved = '';
  if (resolved.startsWith('..') || resolved.startsWith('/')) {
    fail(`资源引用越出发布根目录：${fromFile} -> ${rawReference}`);
  }

  if (resolved === 'api' || resolved.startsWith('api/') ||
      resolved === 'sb' || resolved.startsWith('sb/') ||
      resolved === 'umami' || resolved.startsWith('umami/')) {
    return null;
  }

  if (decoded.endsWith('/') || resolved === '') {
    return path.posix.join(resolved || '.', 'index.html').replace(/^\.\//, '');
  }
  return resolved;
}

function walkFiles(rootDir) {
  const files = [];
  function visit(directory, prefix) {
    const entries = fs.readdirSync(directory, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        visit(fullPath, relativePath);
      } else if (entry.isFile()) {
        files.push(relativePath);
      } else {
        fail(`dist/ 中出现非普通文件：${relativePath}`);
      }
    }
  }
  visit(rootDir, '');
  return files;
}

function extractStringArray(source, constantName, fileLabel) {
  const pattern = new RegExp(`const\\s+${constantName}\\s*=\\s*\\[([\\s\\S]*?)\\];`);
  const match = source.match(pattern);
  if (!match) fail(`${fileLabel} 中找不到 ${constantName} 数组`);
  const values = [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((item) => item[1]);
  if (values.length === 0) fail(`${fileLabel} 中 ${constantName} 数组为空`);
  return values;
}

function main() {
  if (path.dirname(distDir) !== repoRoot || path.basename(distDir) !== 'dist') {
    fail(`拒绝清理非预期输出目录：${distDir}`);
  }

  const tracked = getTrackedFiles();
  for (const relativePath of tracked) {
    if (relativePath.startsWith('/') || relativePath.split('/').includes('..')) {
      fail(`Git 跟踪路径异常：${relativePath}`);
    }
  }

  const trackedDist = tracked.filter((item) => item === 'dist' || item.startsWith('dist/'));
  if (trackedDist.length > 0) {
    fail(`dist/ 中不应存在 Git 跟踪文件：${trackedDist.slice(0, 5).join(', ')}`);
  }

  const trackedSet = new Set(tracked);
  if (!trackedSet.has(PUBLIC_MANIFEST_FILE)) {
    fail(`静态发布清单未被 Git 跟踪：${PUBLIC_MANIFEST_FILE}`);
  }
  const manifestEntries = readPublicManifest();
  const expected = [...manifestEntries].sort();
  const expectedSet = new Set(expected);
  if (expectedSet.size !== expected.length) {
    fail('发布清单存在重复条目');
  }

  for (const relativePath of expected) {
    if (!trackedSet.has(relativePath)) {
      fail(`发布清单中的文件未被 Git 跟踪：${relativePath}`);
    }
    const sourcePath = path.join(repoRoot, ...relativePath.split('/'));
    let sourceStat;
    try {
      sourceStat = fs.lstatSync(sourcePath);
    } catch {
      fail(`发布清单中的源文件不存在：${relativePath}`);
    }
    if (!sourceStat.isFile()) {
      fail(`发布清单中的源文件不是普通文件：${relativePath}`);
    }
  }

  for (const relativePath of tracked) {
    if (EXCLUDED_FILES.has(relativePath)) continue;
    const slashIndex = relativePath.indexOf('/');
    if (slashIndex === -1) continue;
    if (!PUBLIC_DIR_SET.has(relativePath.slice(0, slashIndex))) continue;
    if (!expectedSet.has(relativePath)) {
      fail(`公开目录出现未列入发布清单的 Git 跟踪文件：${relativePath}`);
    }
  }

  for (const requiredFile of REQUIRED_FILES) {
    if (!expectedSet.has(requiredFile)) {
      fail(`缺少必需的白名单文件（未列入发布清单、未跟踪或已被删除）：${requiredFile}`);
    }
  }
  for (const publicDir of PUBLIC_DIRS) {
    if (!expected.some((relativePath) => relativePath.startsWith(`${publicDir}/`))) {
      fail(`白名单目录不存在或没有跟踪文件：${publicDir}/`);
    }
  }
  for (const excludedFile of EXCLUDED_FILES) {
    if (expectedSet.has(excludedFile)) {
      fail(`排除文件意外进入发布清单：${excludedFile}`);
    }
  }

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  let totalBytes = 0;
  const copiedSha256 = new Map();
  for (const relativePath of expected) {
    const sourcePath = path.join(repoRoot, ...relativePath.split('/'));
    const targetPath = path.join(distDir, ...relativePath.split('/'));

    let sourceStat;
    try {
      sourceStat = fs.lstatSync(sourcePath);
    } catch {
      fail(`白名单文件在磁盘上缺失：${relativePath}`);
    }
    if (!sourceStat.isFile()) {
      fail(`白名单条目不是普通文件：${relativePath}`);
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(sourcePath, targetPath);

    const sourceHash = sha256File(sourcePath);
    const targetHash = sha256File(targetPath);
    if (sourceHash !== targetHash) {
      fail(`复制后 SHA-256 不一致：${relativePath}`);
    }

    copiedSha256.set(relativePath, sourceHash);
    totalBytes += sourceStat.size;
  }

  const built = walkFiles(distDir).sort();
  const builtSet = new Set(built);
  const missingInDist = expected.filter((item) => !builtSet.has(item));
  const unexpectedInDist = built.filter((item) => !expectedSet.has(item));
  if (missingInDist.length > 0) {
    fail(`dist/ 缺少文件：${missingInDist.slice(0, 10).join(', ')}`);
  }
  if (unexpectedInDist.length > 0) {
    fail(`dist/ 出现未预期文件：${unexpectedInDist.slice(0, 10).join(', ')}`);
  }
  if (built.length !== expected.length) {
    fail(`dist/ 文件数量不一致：期望 ${expected.length}，实际 ${built.length}`);
  }

  for (const forbiddenFile of FORBIDDEN_DIST_FILES) {
    if (builtSet.has(forbiddenFile)) {
      fail(`禁止发布的文件出现在 dist/：${forbiddenFile}`);
    }
  }
  for (const forbiddenPrefix of FORBIDDEN_DIST_PREFIXES) {
    const leaked = built.find((item) => item.startsWith(forbiddenPrefix));
    if (leaked) {
      fail(`禁止发布的目录内容出现在 dist/：${leaked}`);
    }
  }

  const headerSourceHash = sha256File(path.join(repoRoot, '_headers'));
  const headerDistHash = copiedSha256.get('_headers');
  if (headerSourceHash !== headerDistHash) {
    fail('_headers 复制校验失败');
  }

  let htmlRefsValidated = 0;
  for (const htmlFile of built.filter((item) => item.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(distDir, ...htmlFile.split('/')), 'utf8');
    const refPattern = /\b(?:src|href)\s*=\s*(["'])([^"']+)\1/gi;
    let match;
    while ((match = refPattern.exec(html)) !== null) {
      const resolved = resolveLocalReference(htmlFile, match[2]);
      if (resolved === null) continue;
      if (!builtSet.has(resolved)) {
        fail(`HTML 本地引用缺失：${htmlFile} -> ${match[2]}（解析为 ${resolved}）`);
      }
      htmlRefsValidated += 1;
    }
  }

  let manifestRefsValidated = 0;
  for (const manifestFile of ['manifest.json', 'fancam/manifest.webmanifest']) {
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(distDir, ...manifestFile.split('/')), 'utf8'));
    } catch (error) {
      fail(`${manifestFile} 不是合法 JSON：${error.message}`);
    }
    const references = [];
    if (manifest.start_url) references.push(manifest.start_url);
    for (const icon of manifest.icons || []) {
      if (icon && icon.src) references.push(icon.src);
    }
    for (const shortcut of manifest.shortcuts || []) {
      if (shortcut && shortcut.url) references.push(shortcut.url);
      for (const icon of (shortcut && shortcut.icons) || []) {
        if (icon && icon.src) references.push(icon.src);
      }
    }
    for (const reference of references) {
      const resolved = resolveLocalReference(manifestFile, reference);
      if (resolved === null) continue;
      if (!builtSet.has(resolved)) {
        fail(`PWA 清单引用缺失：${manifestFile} -> ${reference}（解析为 ${resolved}）`);
      }
      manifestRefsValidated += 1;
    }
  }

  let serviceWorkerRefsValidated = 0;
  for (const [swFile, constantName] of [['sw.js', 'STATIC_ASSETS'], ['fancam/sw.js', 'CORE']]) {
    const source = fs.readFileSync(path.join(distDir, ...swFile.split('/')), 'utf8');
    const references = extractStringArray(source, constantName, swFile);
    for (const reference of references) {
      const resolved = resolveLocalReference(swFile, reference);
      if (resolved === null) {
        fail(`Service Worker 出现无法解析的本地引用：${swFile} -> ${reference}`);
      }
      if (!builtSet.has(resolved)) {
        fail(`Service Worker 引用缺失：${swFile} -> ${reference}（解析为 ${resolved}）`);
      }
      serviceWorkerRefsValidated += 1;
    }
  }

  let cssRefsValidated = 0;
  for (const cssFile of built.filter((item) => item.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(distDir, ...cssFile.split('/')), 'utf8');
    const urlPattern = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
    let match;
    while ((match = urlPattern.exec(css)) !== null) {
      const rawReference = match[2].trim();
      if (!rawReference || rawReference.startsWith('#')) continue;
      const resolved = resolveLocalReference(cssFile, rawReference);
      if (resolved === null) continue;
      if (!builtSet.has(resolved)) {
        fail(`CSS 本地引用缺失：${cssFile} -> ${rawReference}（解析为 ${resolved}）`);
      }
      cssRefsValidated += 1;
    }
  }

  if (fs.existsSync(path.join(distDir, 'functions'))) {
    fail('functions/ 被错误复制进了 dist/');
  }
  if (!fs.existsSync(path.join(repoRoot, 'functions'))) {
    fail('仓库根目录缺少 functions/');
  }

  const summary = {
    outputDirectory: 'dist',
    manifestFile: PUBLIC_MANIFEST_FILE,
    manifestFiles: expected.length,
    files: built.length,
    bytes: totalBytes,
    sha256VerifiedFiles: copiedSha256.size,
    excludedFiles: [...EXCLUDED_FILES],
    headersSha256: headerDistHash,
    htmlRefsValidated,
    manifestRefsValidated,
    serviceWorkerRefsValidated,
    cssRefsValidated,
    functionsAtRepoRoot: true,
    functionsInDist: false,
    feedsDataInDist: false,
  };
  console.log(JSON.stringify(summary, null, 2));
}

main();
