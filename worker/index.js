'use strict';

const cfg = require('./src/config');
const queue = require('./src/queue');
const { build } = require('./src/build');

// Poll the queue and build one job at a time. The worker is intended to run on
// a host with the Android SDK + Gradle installed (see worker/README.md).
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

function main() {
  cfg.requireSecrets();
  console.log('[worker] Fab Hub APK worker started; polling every ' + cfg.pollMs + 'ms');
  setInterval(tick, cfg.pollMs);
  tick();
}

main();