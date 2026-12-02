'use strict';

const { uid, creds, rest, rateLimit, rateLimitIp, globalConcurrency, validateConfig, send, safeUrl } = require('./_lib');
const buildHandler = require('./_build');
const statusHandler = require('./_status');
const historyHandler = require('./_history');
const downloadHandler = require('./_download');
const jobHandler = require('./_job');
const uploadHandler = require('./_upload');

const ROUTES = {
  'POST /build': buildHandler,
  'GET /status': statusHandler,
  'GET /history': historyHandler,
  'GET /download': downloadHandler,
  'DELETE /job': jobHandler,
  'POST /upload': uploadHandler,
};

const NO_UID_ROUTES = new Set(['GET /DOWNLOAD']);

module.exports = async (req, res) => {
  const rawPath = req.query.path;
  const pathParts = (Array.isArray(rawPath) ? rawPath : [rawPath]).filter(Boolean);
  const routeKey = (req.method + ' ' + '/' + pathParts.join('/')).toUpperCase();

  const c = creds();
  if (!c) return send(res, 503, { error: 'Build service is not configured.' });

  const handler = ROUTES[routeKey];
  if (!handler) return send(res, 404, { error: 'Not found.', path: pathParts, method: req.method });

  const id = uid(req);
  if (!id && !NO_UID_ROUTES.has(routeKey)) return send(res, 401, { error: 'Missing or invalid device id.' });

  const ipHash = hashIp(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown');
  if (!rateLimit('build:' + (id || 'anon'), 10, 60 * 60 * 1000)) return send(res, 429, { error: 'Too many builds from this device. Try again later.' });
  if (!rateLimitIp('build:ip:' + ipHash, 20, 60 * 60 * 1000)) return send(res, 429, { error: 'Too many builds from this IP. Try again later.' });

  if (['POST /BUILD', 'POST /UPLOAD'].includes(routeKey)) {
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