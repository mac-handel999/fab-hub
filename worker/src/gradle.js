'use strict';

const { spawn } = require('child_process');
const cfg = require('./config');

// Run the Gradle release build. Compilation happens only on the worker host,
// never inside a Vercel function or the browser.
function run(projectDir, log) {
  return new Promise((resolve) => {
    const args = ['assembleRelease', '--no-daemon', '--stacktrace'];
    const p = spawn(cfg.gradleBin, args, {
      cwd: projectDir,
      env: { ...process.env, ANDROID_HOME: process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '' },
    });
    let out = '';
    const onData = (d) => {
      const s = d.toString();
      out += s;
      if (log) s.split('\n').forEach((l) => l.trim() && log(l.trim()));
    };
    p.stdout.on('data', onData);
    p.stderr.on('data', onData);
    const timer = setTimeout(() => { p.kill('SIGKILL'); }, cfg.buildTimeoutMs);
    p.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, output: out.slice(-8000) });
    });
    p.on('error', (err) => { clearTimeout(timer); resolve({ ok: false, code: -1, output: String(err) }); });
  });
}

module.exports = { run };