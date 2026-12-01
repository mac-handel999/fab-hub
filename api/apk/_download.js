'use strict';

const { rest, send } = require('./_lib');

module.exports = async (req, res, uid, c) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  const jobId = req.query.jobId;
  if (!jobId) return send(res, 400, { error: 'Missing jobId.' });

  const r = await rest(c, 'apk_builds?select=storage_path,build_status&user_id=eq.' + uid + '&id=eq.' + encodeURIComponent(jobId));
  if (!r.ok) return send(res, 502, { error: 'Could not read build.' });
  const rows = await r.json();
  if (!rows || !rows.length) return send(res, 404, { error: 'Build not found.' });
  const j = rows[0];
  if (j.build_status !== 'completed' || !j.storage_path) return send(res, 409, { error: 'APK is not ready yet.' });

  const s = await fetch(c.url + '/storage/v1/object/sign/' + c.bucket + '/' + j.storage_path, {
    method: 'POST',
    headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!s.ok) return send(res, 502, { error: 'Could not sign the download URL.' });
  const data = await s.json();
  const signed = data.signedURL ? c.url + '/storage/v1' + data.signedURL : data.signedUrl;
  res.statusCode = 302;
  res.setHeader('Location', signed);
  res.end();
};