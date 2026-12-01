'use strict';

const { rest, validateConfig, send } = require('./_lib');

module.exports = async (req, res, uid, c) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });

  const v = validateConfig(req.body || {});
  if (v.error) return send(res, 400, { error: v.error });
  const cfg = v.config;

  const row = {
    user_id: uid,
    app_name: cfg.name,
    package_id: cfg.packageId,
    source_type: cfg.method,
    source_url: cfg.source.url || null,
    source_path: null,
    source_filename: null,
    app_icon_url: cfg.icon && /^https?:/i.test(cfg.icon) ? cfg.icon : null,
    version_name: cfg.versionName,
    version_code: cfg.versionCode,
    config: cfg,
    build_status: 'queued',
    build_progress: 0,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };

  if (cfg.method === 'files') {
    const p = (req.body && req.body.sourcePath) || '';
    if (!p.startsWith(uid + '/') || !/\.zip$/i.test(p)) return send(res, 400, { error: 'Upload the website .zip first.' });
    row.source_path = p;
    row.source_filename = (req.body.sourceName || 'website.zip').slice(0, 120);
  }

  const r = await rest(c, 'apk_builds', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(row),
  });
  if (!r.ok) return send(res, 502, { error: 'Could not queue the build.', detail: (await r.text()).slice(0, 300) });
  const rows = await r.json();
  const job = Array.isArray(rows) ? rows[0] : rows;
  return send(res, 202, { jobId: job.id, status: job.build_status });
};