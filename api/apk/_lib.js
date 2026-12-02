'use strict';

const crypto = require('crypto');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PKG_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const RESERVED_PREFIXES = ['com.google.', 'com.android.', 'android.', 'app.fabhub.'];
const REQUIRED_PREFIX = 'app.fabhub.';
const DOWNLOAD_TTL_MS = 10 * 60 * 1000;

function uid(req) {
  const v = req.headers['x-fabhub-uid'] || req.headers['X-FabHub-Uid'];
  return UUID_RE.test(String(v || '')) ? String(v) : null;
}

function creds() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.APK_BUCKET || 'apk-builds';
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key, bucket };
}

function sbHeaders(c, extra) {
  return {
    apikey: c.key,
    Authorization: 'Bearer ' + c.key,
    'Content-Type': 'application/json',
    ...(extra || {}),
  };
}

async function rest(c, path, opts) {
  return fetch(c.url + '/rest/v1/' + path, { ...(opts || {}), headers: sbHeaders(c, (opts || {}).headers) });
}

const buckets = new Map();
function rateLimit(id, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(id);
  if (!b || now - b.start > windowMs) { b = { start: now, count: 0 }; buckets.set(id, b); }
  b.count += 1;
  return b.count <= max;
}

function hashIp(ip) {
  let h = 0;
  for (let i = 0; i < ip.length; i++) h = ((h << 5) - h + ip.charCodeAt(i)) | 0;
  return Math.abs(h).toString(16);
}

function rateLimitIp(ipHash, max, windowMs) {
  const id = 'ip:' + ipHash;
  return rateLimit(id, max, windowMs);
}

const globalConcurrency = (() => {
  let current = 0;
  const MAX = 3;
  return {
    async acquire() {
      if (current >= MAX) return false;
      current++;
      return () => { current = Math.max(0, current - 1); };
    },
  };
})();

function safeUrl(u) {
  try {
    const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u);
    if (x.protocol !== 'https:') return null;
    const h = x.hostname;
    if (!h.includes('.') || /^(127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^\[|\.local$|\.internal$/.test(h)) return null;
    return x.href;
  } catch { return null; }
}

function validateConfig(b) {
  const c = b && b.config ? b.config : b;
  if (!c || typeof c !== 'object') return { error: 'Missing configuration.' };
  const method = c.method === 'files' ? 'files' : 'url';
  const name = String(c.name || '').trim().slice(0, 40);
  let packageId = String(c.packageId || '').trim();
  const versionName = String(c.versionName || '1.0.0').trim().slice(0, 20);
  const versionCode = parseInt(c.versionCode, 10);
  if (!name) return { error: 'App name is required.' };
  if (!packageId.startsWith(REQUIRED_PREFIX)) return { error: 'Package ID must start with "app.fabhub.".' };
  const suffix = packageId.slice(REQUIRED_PREFIX.length);
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test(suffix)) return { error: 'Invalid package ID suffix.' };
  for (const p of RESERVED_PREFIXES) {
    if (packageId.startsWith(p) && p !== REQUIRED_PREFIX) return { error: 'Reserved package ID prefix.' };
  }
  if (!Number.isInteger(versionCode) || versionCode < 1) return { error: 'Invalid version code.' };

  let source;
  if (method === 'url') {
    const url = safeUrl(c.source && c.source.url ? c.source.url : c.url);
    if (!url) return { error: 'A valid public HTTPS URL is required.' };
    source = { type: 'url', url };
  } else {
    source = { type: 'files' };
  }

  const wv = c.webview || {};
  const security = c.security || {};
  const config = {
    method,
    name,
    packageId,
    versionName,
    versionCode,
    icon: /^data:image\//i.test(c.icon || '') ? c.icon : undefined,
    theme: ['light', 'dark', 'system'].includes(c.theme) ? c.theme : 'system',
    orientation: ['default', 'portrait', 'landscape'].includes(c.orientation) ? c.orientation : 'default',
    statusBar: /^#[0-9a-f]{6}$/i.test(c.statusBar || '') ? c.statusBar : '#0f172a',
    navBar: /^#[0-9a-f]{6}$/i.test(c.navBar || '') ? c.navBar : '#0f172a',
    splash: { enabled: !!(c.splash && c.splash.enabled), color: /^#[0-9a-f]{6}$/i.test((c.splash && c.splash.color) || '') ? c.splash.color : '#0b1020' },
    source,
    webview: {
      javascript: wv.javascript !== false,
      domStorage: wv.domStorage !== false,
      fileUploads: !!wv.fileUploads,
      downloads: !!wv.downloads,
      camera: !!wv.camera,
      location: !!wv.location,
      externalLinks: ['browser', 'customtab', 'webview'].includes(wv.externalLinks) ? wv.externalLinks : 'browser',
      offlineFallback: !!wv.offlineFallback,
      offlineUrl: safeUrl(wv.offlineUrl) || undefined,
      backNavigation: wv.backNavigation !== false,
      fullscreen: wv.fullscreen !== false,
    },
    security: {
      safeBrowsingKey: security.safeBrowsingKey || '',
      reportUrl: security.reportUrl || '',
      blocklistUrl: security.blocklistUrl || '',
    },
  };
  return { config };
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}

function downloadSecret() {
  return process.env.DOWNLOAD_SIGNING_SECRET || '';
}

function signDownload(jobId) {
  const secret = downloadSecret();
  if (!secret) return null;
  const exp = Date.now() + DOWNLOAD_TTL_MS;
  const payload = jobId + '.' + exp;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return { token: payload + '.' + sig, exp };
}

function verifyDownload(token) {
  try {
    const secret = downloadSecret();
    if (!secret || !token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [jobId, expStr, sig] = parts;
    if (!jobId || !expStr || !sig) return null;
    const exp = parseInt(expStr, 10);
    if (!Number.isFinite(exp)) return null;
    if (Date.now() > exp) return null;
    const expected = crypto.createHmac('sha256', secret).update(jobId + '.' + expStr).digest('hex');
    const a = Buffer.from(sig, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return null;
    if (!crypto.timingSafeEqual(a, b)) return null;
    return { jobId, exp };
  } catch {
    return null;
  }
}

module.exports = { uid, creds, rest, rateLimit, rateLimitIp, globalConcurrency, safeUrl, validateConfig, send, UUID_RE, hashIp, signDownload, verifyDownload };