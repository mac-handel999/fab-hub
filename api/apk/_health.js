'use strict';

const { send } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const bucket = process.env.APK_BUCKET || 'apk-builds';
  const secret = process.env.DOWNLOAD_SIGNING_SECRET || '';

  let bucketReachable = false;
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

  return send(res, 200, {
    supabaseUrl: !!url,
    serviceKey: !!key,
    bucket: !!bucket,
    downloadSecret: !!secret,
    bucketReachable,
  });
};