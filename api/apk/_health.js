'use strict';

const { send } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const bucket = process.env.APK_BUCKET || 'apk-builds';
  const secret = process.env.DOWNLOAD_SIGNING_SECRET || '';
  const ghToken = process.env.GITHUB_TOKEN || '';
  const ghRepo = process.env.GITHUB_REPO || '';
  const ghWorkflow = process.env.GITHUB_WORKFLOW || 'build-apk.yml';

  let bucketReachable = false;
  let ghWorkflowExists = false;
  if (url && key) {
    try {
      const r = await fetch(url.replace(/\/$/, '') + '/storage/v1/object/list/' + bucket, {
        method: 'POST',
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: '', limit: 1 }),
        signal: AbortSignal.timeout(5000),
      });
      bucketReachable = r.ok;
    } catch { bucketReachable = false; }
  }
  if (ghToken && ghRepo) {
    try {
      const r = await fetch(`https://api.github.com/repos/${ghRepo}/actions/workflows/${ghWorkflow}`, {
        headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(5000),
      });
      ghWorkflowExists = r.ok;
    } catch { ghWorkflowExists = false; }
  }

  return send(res, 200, {
    supabaseUrl: !!url,
    serviceKey: !!key,
    bucket: !!bucket,
    downloadSecret: !!secret,
    bucketReachable,
    githubConfigured: !!ghToken && !!ghRepo && ghWorkflowExists,
  });
};