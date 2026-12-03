'use strict';

const cfg = require('./src/config');
const queue = require('./src/queue');
const { build } = require('./src/build');

async function runOnce(jobId) {
  cfg.requireSecrets();
  console.log('[worker] Claiming specific job:', jobId);
  const job = await queue.claimSpecific(jobId);
  if (!job) {
    console.log('[worker] Job not found or not claimable:', jobId);
    process.exit(1);
  }
  console.log('[worker] Building job:', job.id);
  await build(job);
  console.log('[worker] Job completed:', job.id);
}

async function runDrain() {
  cfg.requireSecrets();
  console.log('[worker] Drain mode: processing queued jobs');
  for (let i = 0; i < 10; i++) {
    const job = await queue.claim();
    if (!job) break;
    console.log('[worker] Claimed job:', job.id);
    try {
      await build(job);
      console.log('[worker] Completed job:', job.id);
    } catch (e) {
      console.error('[worker] Job failed:', job.id, e && e.message ? e.message : e);
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--once') && args.includes('--job')) {
    const idx = args.indexOf('--job');
    const jobId = args[idx + 1];
    if (!jobId) {
      console.error('[worker] --job requires a job ID');
      process.exit(1);
    }
    runOnce(jobId).catch(e => {
      console.error('[worker] Build failed:', e && e.message ? e.message : e);
      process.exit(1);
    });
    return;
  }
  if (args.includes('--drain')) {
    runDrain().catch(e => {
      console.error('[worker] Drain error:', e && e.message ? e.message : e);
      process.exit(1);
    });
    return;
  }
  // Default: polling mode
  cfg.requireSecrets();
  console.log('[worker] Fab Hub APK worker started; polling every ' + cfg.pollMs + 'ms');
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const job = await queue.claim();
      if (job) await build(job);
    } catch (e) {
      console.error('[worker] error: ' + ((e && e.message) || e));
    } finally {
      busy = false;
    }
  }
  setInterval(tick, cfg.pollMs);
  tick();
}

main();