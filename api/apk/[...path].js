'use strict';

const { uid, creds, rest, rateLimit, rateLimitIp, globalConcurrency, validateConfig, send, safeUrl } = require('./_lib');
const buildHandler = require('./_build');
const statusHandler = require('./_status');
const historyHandler = require('./_history');
const downloadHandler = require('./_download');
const jobHandler = require('./_job');
const uploadHandler = require('./_upload');
const healthHandler = require('./_health');

const ROUTES = {
  'POST /build': buildHandler,
  'GET /status': statusHandler,
  'GET /history': historyHandler,
  'GET /download': downloadHandler,
  'DELETE /job': jobHandler,
  'POST /upload': uploadHandler,
  'GET /health': healthHandler,
};

const NO_UID_ROUTES = new Set(['GET /download', 'GET /health']);
const NO_CREDS_ROUTES = new Set(['GET /health']);

module.exports = async (req, res) => {
  // Vercel dev may not populate req.query.path for catch-all routes.
  // Parse the path segments from req.url as a fallback.
  let pathParts = [];
  const rawPath = req.query.path;
  if (Array.isArray(rawPath)) pathParts = rawPath.filter(Boolean);
  else if (typeof rawPath === 'string' && rawPath) pathParts = [rawPath];
  else {
    // Fallback: extract from URL after /api/apk/
    const m = (req.url || '').match(/\/api\/apk\/([^?]+)/);
    if (m) pathParts = m[1].split('/').filter(Boolean);
  }
  const routeKey = req.method + ' /' + pathParts.join('/').toLowerCase();

  const handler = ROUTES[routeKey];
  if (!handler) return send(res, 404, { error: 'Not found.', path: pathParts, method: req.method });

  const c = creds();
  if (!c && !NO_CREDS_ROUTES.has(routeKey)) {
    const missing = [];
    if (!process.env.SUPABASE_URL) missing.push('SUPABASE_URL');
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    const isProd = process.env.VERCEL_ENV === 'production';
    return send(res, 503, {
      error: isProd ? 'Build service is not configured.' : 'Build service is not configured. Missing: ' + missing.join(', '),
      missing: isProd ? undefined : missing,
    });
  }

  const id = uid(req);
  if (!id && !NO_UID_ROUTES.has(routeKey)) return send(res, 401, { error: 'Missing or invalid device id.' });

  // Rate limit only expensive operations (build/upload), not status polling
  if (['POST /build', 'POST /upload'].includes(routeKey)) {
    const ipHash = hashIp(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown');
    if (!rateLimit('build:' + (id || 'anon'), 10, 60 * 60 * 1000)) return send(res, 429, { error: 'Too many builds from this device. Try again later.' });
    if (!rateLimitIp('build:ip:' + ipHash, 20, 60 * 60 * 1000)) return send(res, 429, { error: 'Too many builds from this IP. Try again later.' });
    const released = await globalConcurrency.acquire();
    if (!released) return send(res, 429, { error: 'Build queue full. Try again later.' });
    req._concurrencyRelease = released;
  }

  try {
    await handler(req, res, id, c);
  } finally {
    if (req._concurrencyRelease) req._concurrencyRelease();
  }
};

function hashIp(ip) {
  let h = 0;
  for (let i = 0; i < ip.length; i++) h = ((h << 5) - h + ip.charCodeAt(i)) | 0;
  return Math.abs(h).toString(16);
}