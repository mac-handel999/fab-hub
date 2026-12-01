'use strict';

const cfg = require('./config');
const fs = require('fs');
const path = require('path');

const base = () => cfg.supabaseUrl.replace(/\/$/, '') + '/storage/v1/object/' + cfg.bucket;

async function upload(localPath, objectPath) {
  cfg.requireSecrets();
  const r = await fetch(base() + '/' + objectPath, {
    method: 'POST',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: 'Bearer ' + cfg.serviceKey,
      'Content-Type': 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: fs.readFileSync(localPath),
  });
  if (!r.ok) throw new Error('storage upload failed: ' + r.status + ' ' + (await r.text()));
  return objectPath;
}

async function download(objectPath, destPath) {
  cfg.requireSecrets();
  const r = await fetch(base() + '/' + objectPath, {
    headers: { apikey: cfg.serviceKey, Authorization: 'Bearer ' + cfg.serviceKey },
  });
  if (!r.ok) throw new Error('storage download failed: ' + r.status);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, Buffer.from(await r.arrayBuffer()));
  return destPath;
}

module.exports = { upload, download };