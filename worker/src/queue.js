'use strict';

const cfg = require('./config');

// Minimal Supabase-backed job queue + build-log writer.
// Jobs live in the `apk_builds` table (see supabase/apk_builds.sql).
function headers() {
  return {
    apikey: cfg.serviceKey,
    Authorization: 'Bearer ' + cfg.serviceKey,
    'Content-Type': 'application/json',
  };
}

async function claim() {
  cfg.requireSecrets();
  const base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/apk_builds';
  const q = base + '?select=*&build_status=eq.queued&order=created_at.asc&limit=1';
  const r = await fetch(q, { headers: headers() });
  if (!r.ok) throw new Error('claim select failed: ' + r.status);
  const rows = await r.json();
  if (!rows || !rows.length) return null;
  const job = rows[0];
  // Atomic-ish claim: only move queued -> building.
  const up = await fetch(base + '?id=eq.' + encodeURIComponent(job.id) + '&build_status=eq.queued', {
    method: 'PATCH',
    headers: { ...headers(), Prefer: 'return=representation' },
    body: JSON.stringify({ build_status: 'building', build_progress: 5, build_stage: 'Preparing Android project', updated_at: new Date().toISOString() }),
  });
  if (!up.ok) return null; // someone else claimed it
  const claimed = await up.json();
  return Array.isArray(claimed) && claimed.length ? claimed[0] : { ...job, build_status: 'building' };
}

async function claimSpecific(id) {
  cfg.requireSecrets();
  const base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/apk_builds';
  // Atomic claim: only move queued -> building for this specific ID.
  const up = await fetch(base + '?id=eq.' + encodeURIComponent(id) + '&build_status=eq.queued', {
    method: 'PATCH',
    headers: { ...headers(), Prefer: 'return=representation' },
    body: JSON.stringify({ build_status: 'building', build_progress: 5, build_stage: 'Preparing Android project', updated_at: new Date().toISOString() }),
  });
  if (!up.ok) return null; // not found or not claimable
  const claimed = await up.json();
  return Array.isArray(claimed) && claimed.length ? claimed[0] : null;
}

async function progress(id, pct, stage) {
  const base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/apk_builds?id=eq.' + encodeURIComponent(id);
  await fetch(base, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ build_progress: pct, build_stage: stage, updated_at: new Date().toISOString() }),
  }).catch(() => {});
}

async function log(id, line) {
  const base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/apk_builds?id=eq.' + encodeURIComponent(id);
  // Append is done server-side by the DB trigger; here we send the new line.
  await fetch(base, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ build_log: line, updated_at: new Date().toISOString() }),
  }).catch(() => {});
}

async function complete(id, fields) {
  const base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/apk_builds?id=eq.' + encodeURIComponent(id);
  await fetch(base, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({
      build_status: 'completed',
      build_progress: 100,
      build_stage: 'Completed',
      completed_at: new Date().toISOString(),
      ...fields,
    }),
  });
}

async function fail(id, message) {
  const base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/apk_builds?id=eq.' + encodeURIComponent(id);
  await fetch(base, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({
      build_status: 'failed',
      build_stage: 'Failed',
      build_log: String(message).slice(0, 8000),
      completed_at: new Date().toISOString(),
    }),
  });
}

module.exports = { claim, claimSpecific, progress, log, complete, fail };
