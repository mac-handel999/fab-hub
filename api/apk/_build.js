'use strict';

const { rest, validateConfig, send } = require('./_lib');

async function dispatchWorkflow(jobId) {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  const workflow = process.env.GITHUB_WORKFLOW || 'build-apk.yml';
  const ref = process.env.GITHUB_REF || 'main';
  if (!token || !repo) return { ok: false, error: 'GitHub not configured' };
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref, inputs: { build_id: jobId } }),
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      return { ok: false, error: `Dispatch failed: ${r.status} ${txt.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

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
    dispatched_at: new Date().toISOString(),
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

  // Dispatch GitHub Actions workflow
  const dispatch = await dispatchWorkflow(job.id);
  if (!dispatch.ok) {
    console.error('[build] GitHub dispatch failed:', dispatch.error);
    // Don't fail the request; the scheduled sweep will pick it up
  }

  return send(res, 202, { jobId: job.id, status: job.build_status });
};