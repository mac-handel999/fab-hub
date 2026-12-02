'use strict';

const { rest, send, verifyDownload } = require('./_lib');

module.exports = async (req, res, uid, c) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  const token = req.query.token;
  if (!token) return send(res, 400, { error: 'Missing download token.' });

  const verified = verifyDownload(token);
  if (!verified) return send(res, 403, { error: 'Invalid or expired download link.' });

  const jobId = verified.jobId;
  const r = await rest(c, 'apk_builds?select=storage_path,build_status,source_url,app_name,version_name&id=eq.' + encodeURIComponent(jobId));
  if (!r.ok) return send(res, 502, { error: 'Could not read build.' });
  const rows = await r.json();
  if (!rows || !rows.length) return send(res, 404, { error: 'Build not found.' });
  const j = rows[0];
  if (j.build_status !== 'completed' || !j.storage_path) return send(res, 409, { error: 'APK is not ready yet.' });

  if (j.source_url) {
    const blocklistUrl = process.env.BLOCKLIST_URL || '';
    if (blocklistUrl) {
      try {
        const bl = await fetch(blocklistUrl, { signal: AbortSignal.timeout(5000) });
        if (bl.ok) {
          const text = await bl.text();
          const domain = new URL(j.source_url).hostname;
          if (text.split('\n').some(l => l.trim() === domain)) {
            return send(res, 403, { error: 'This domain has been blocked.' });
          }
        }
      } catch { /* fail open: if blocklist unreachable, allow download */ }
    }
  }

  const s = await fetch(c.url + '/storage/v1/object/sign/' + c.bucket + '/' + j.storage_path, {
    method: 'POST',
    headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!s.ok) return send(res, 502, { error: 'Could not sign the download URL.' });
  const data = await s.json();
  let signed = data.signedURL ? c.url + '/storage/v1' + data.signedURL : data.signedUrl;

  const appName = (j.app_name || 'app').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
  const version = (j.version_name || '1.0.0').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 20);
  const filename = appName + '-' + version + '.apk';

  const signedUrl = new URL(signed);
  signedUrl.searchParams.set('download', filename);
  signed = signedUrl.href;

  res.statusCode = 302;
  res.setHeader('Location', signed);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end();
};