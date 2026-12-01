'use strict';

const { rest, send } = require('./_lib');

module.exports = async (req, res, uid, c) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  const r = await rest(c, 'apk_builds?select=id,app_name,package_id,source_type,build_status,build_progress,build_stage,apk_size,created_at,completed_at&user_id=eq.' + uid + '&order=created_at.desc&limit=50');
  if (!r.ok) return send(res, 502, { error: 'Could not read build history.' });
  return send(res, 200, { builds: await r.json() });
};