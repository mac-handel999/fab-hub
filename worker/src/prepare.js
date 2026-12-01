'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const cfg = require('./config');

const TEMPLATE = path.join(__dirname, '..', 'template');
const TEXT_EXT = new Set(['.gradle', '.xml', '.kt', '.properties', '.pro', '.json', '.txt', '.cfg']);

function bool(v) { return v ? 'true' : 'false'; }

function tokens(job) {
  const c = job.config || {};
  const src = c.source || {};
  const wv = c.webview || {};
  const pkg = c.packageId || 'com.fabhub.app';
  const isFiles = (c.method || src.type) === 'files' || job.source_type === 'files';
  const safeBrowsingKey = process.env.SAFE_BROWSING_KEY || '';
  const reportUrl = process.env.REPORT_URL || '';
  const blocklistUrl = process.env.BLOCKLIST_URL || '';
  return {
    __APP_NAME__: c.name || 'App',
    __PACKAGE_ID__: pkg,
    __PACKAGE_PATH__: pkg.replace(/\./g, '/'),
    __VERSION_NAME__: c.versionName || '1.0.0',
    __VERSION_CODE__: String(c.versionCode || 1),
    __STATUS_COLOR__: c.statusBar || '#0f172a',
    __NAV_COLOR__: c.navBar || '#0f172a',
    __SPLASH_COLOR__: (c.splash && c.splash.color) || '#0b1020',
    __THEME__: (c.theme === 'light') ? 'Light' : (c.theme === 'dark') ? 'Dark' : 'DayNight',
    __ORIENTATION__: c.orientation || 'default',
    __SOURCE_URL__: isFiles ? '' : (src.url || ''),
    __ENTRY_FILE__: src.entry || 'index.html',
    __OFFLINE_URL__: (wv.offlineUrl) || '',
    __EXTERNAL__: wv.externalLinks || 'browser',
    __JS__: bool(wv.javascript !== false),
    __DOM__: bool(wv.domStorage !== false),
    __UPLOADS__: bool(!!wv.fileUploads),
    __DOWNLOADS__: bool(!!wv.downloads),
    __CAMERA__: bool(!!wv.camera),
    __LOCATION__: bool(!!wv.location),
    __OFFLINE__: bool(!!wv.offlineFallback),
    __BACK__: bool(wv.backNavigation !== false),
    __FULLSCREEN__: bool(wv.fullscreen !== false),
    __SAFE_BROWSING_KEY__: safeBrowsingKey,
    __REPORT_URL__: reportUrl,
    __BLOCKLIST_URL__: blocklistUrl,
  };
}

function substitute(text, map) {
  let out = text;
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(v);
  return out;
}

function walk(dir, cb) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, cb);
    else cb(p);
  }
}

function safeName(name) {
  if (!name || name.endsWith('/')) return true;
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.includes('\\')) return false;
  if (name.split('/').includes('..')) return false;
  return true;
}

function checkExtension(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return cfg.zipAllowedExt.includes(ext);
}

function extractAssets(zipPath, assetsDir, log) {
  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries();
  if (entries.length > cfg.zipMaxFiles) throw new Error('source has more than ' + cfg.zipMaxFiles + ' files');
  let total = 0;
  fs.mkdirSync(assetsDir, { recursive: true });
  for (const e of entries) {
    if (e.isDirectory) continue;
    if (!safeName(e.entryName)) throw new Error('unsafe path in archive: ' + e.entryName);
    if (!checkExtension(e.entryName)) throw new Error('disallowed file type: ' + e.entryName);
    total += e.header.size;
    if (total > cfg.zipMaxBytes) throw new Error('source exceeds ' + (cfg.zipMaxBytes / 1024 / 1024) + ' MB uncompressed');
    const dest = path.join(assetsDir, e.entryName);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.getData());
  }
  if (log) log('Extracted ' + entries.length + ' entries into assets');
  return entries.length;
}

// Copy the fixed template, substitute tokens, and inject uploaded assets.
function prepare(job, workDir) {
  const projectDir = path.join(workDir, job.id);
  fs.rmSync(projectDir, { recursive: true, force: true });
  fs.mkdirSync(projectDir, { recursive: true });
  fs.cpSync(TEMPLATE, projectDir, { recursive: true });

  const map = tokens(job);
  walk(projectDir, (file) => {
    if (!TEXT_EXT.has(path.extname(file))) return;
    fs.writeFileSync(file, substitute(fs.readFileSync(file, 'utf8'), map));
  });

  const c = job.config || {};
  const isFiles = (c.method || (c.source && c.source.type)) === 'files' || job.source_type === 'files';
  if (isFiles && job.source_path) {
    const zipPath = path.join(workDir, job.id + '.zip');
    if (!fs.existsSync(zipPath)) throw new Error('source archive missing: ' + job.source_path);
    extractAssets(zipPath, path.join(projectDir, 'app/src/main/assets'), (m) => console.log('[prepare] ' + m));
  }
  return projectDir;
}

module.exports = { prepare, extractAssets, tokens };