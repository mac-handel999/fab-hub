'use strict';

const { rest, send } = require('./_lib');

module.exports = async (req, res, uid, c) => {
  if (req.method !== 'DELETE') return send(res, 405, { error: 'Method not allowed.' });

  const jobId = req.query.jobId;
  if (!jobId) return send(res, 400, { error: 'Missing jobId.' });

  const r = await rest(c, 'apk_builds?select=storage_path,source_path&user_id=eq.' + uid + '&id=eq.' + encodeURIComponent(jobId));
  if (!r.ok) return send(res, 502, { error: 'Could not read build.' });
  const rows = await r.json();
  if (!rows || !rows.length) return send(res, 404, { error: 'Build not found.' });
  const j = rows[0];

  for (const p of [j.storage_path, j.source_path]) {
    if (!p) continue;
    await fetch(c.url + '/storage/v1/object/' + c.bucket + '/' + p, {
      method: 'DELETE',
      headers: { apikey: c.key, Authorization: 'Bearer ' + c.key },
    }).catch(() => {});
  }

  const d = await rest(c, 'apk_builds?user_id=eq.' + uid + '&id=eq.' + encodeURIComponent(jobId), { method: 'DELETE' });
  if (!d.ok) return send(res, 502, { error: 'Could not delete build.' });
  return send(res, 200, { ok: true });
};