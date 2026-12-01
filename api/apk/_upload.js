'use strict';

const { creds, send } = require('./_lib');

module.exports = async (req, res, uid, c) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });

  const name = String((req.body && req.body.name) || 'website.zip').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const path = uid + '/' + Date.now() + '-' + name;

  const s = await fetch(c.url + '/storage/v1/object/upload/sign/' + c.bucket + '/' + path, {
    method: 'POST',
    headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 600 }),
  });
  if (!s.ok) return send(res, 502, { error: 'Could not create an upload URL.' });
  const data = await s.json();
  const uploadUrl = data.signedUploadURL ? c.url + '/storage/v1' + data.signedUploadURL : data.signedUploadUrl;
  return send(res, 200, { path, uploadUrl });
};