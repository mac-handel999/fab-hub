'use strict';

const { rest, send, signDownload } = require('./_lib');

module.exports = async (req, res, uid, c) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  const jobId = req.query.jobId;
  if (!jobId) return send(res, 400, { error: 'Missing jobId.' });

  const r = await rest(c, 'apk_builds?select=id,build_status,build_progress,build_stage,build_log,apk_size,signing_fingerprint,created_at,completed_at&id=eq.' + encodeURIComponent(jobId) + '&user_id=eq.' + uid);
  if (!r.ok) return send(res, 502, { error: 'Could not read build status.' });
  const rows = await r.json();
  if (!rows || !rows.length) return send(res, 404, { error: 'Build not found.' });
  const j = rows[0];
  const failed = j.build_status === 'failed';
  const completed = j.build_status === 'completed';
  const signed = completed ? signDownload(j.id) : null;
  return send(res, 200, {
    jobId: j.id,
    status: j.build_status,
    progress: j.build_progress,
    stage: j.build_stage,
    error: failed ? String(j.build_log || '').slice(-500) : undefined,
    downloadReady: completed,
    downloadUrl: signed ? '/api/apk/download?token=' + encodeURIComponent(signed.token) : undefined,
    downloadExpiresAt: signed ? new Date(signed.exp).toISOString() : undefined,
    apkSize: j.apk_size,
    signingFingerprint: j.signing_fingerprint,
    createdAt: j.created_at,
    completedAt: j.completed_at,
  });
};