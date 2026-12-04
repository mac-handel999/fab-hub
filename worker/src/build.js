'use strict';

const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const queue = require('./queue');
const storage = require('./storage');
const { prepare } = require('./prepare');
const gradle = require('./gradle');
const sign = require('./sign');

function findApk(projectDir) {
  const rel = path.join('app', 'build', 'outputs', 'apk', 'release');
  const dir = path.join(projectDir, rel);
  const unsigned = path.join(dir, 'app-release-unsigned.apk');
  if (fs.existsSync(unsigned)) return { dir, unsigned };
  const any = fs.readdirSync(dir).find((f) => f.endsWith('.apk'));
  if (any) return { dir, unsigned: path.join(dir, any) };
  throw new Error('Gradle produced no APK in ' + dir);
}

async function build(job) {
  const id = job.id;
  const workDir = path.join(cfg.workRoot);
  fs.mkdirSync(workDir, { recursive: true });
  const log = (l) => { console.log('[' + id + '] ' + l); queue.log(id, l).catch(() => {}); };

  try {
    await queue.progress(id, 10, 'Preparing Android project');
    const c = job.config || {};
    const isFiles = (c.method || (c.source && c.source.type)) === 'files' || job.source_type === 'files';
    if (isFiles && job.source_path) {
      const zipPath = path.join(workDir, id + '.zip');
      await storage.download(job.source_path, zipPath);
      log('Downloaded source archive');
    }

    await queue.progress(id, 20, 'Configuring application');
    const projectDir = prepare(job, workDir);
    log('Prepared fixed Kotlin WebView template');

    await queue.progress(id, 35, 'Compiling resources');
    const g = await gradle.run(projectDir, log);
    if (!g.ok) throw new Error('Gradle build failed:\n' + g.output);
    log('Gradle assembleRelease succeeded');

    await queue.progress(id, 78, 'Signing APK');
    const { dir, unsigned } = findApk(projectDir);
    const outApk = path.join(dir, 'app-release.apk');
    sign.sign(unsigned, outApk, log);

    await queue.progress(id, 88, 'Verifying APK');
    const fp = sign.verifyFingerprint(outApk);
    if (!fp) throw new Error('APK signature verification failed');
    log('Verified signature SHA-256 ' + fp);

    await queue.progress(id, 95, 'Uploading APK');
    const objectPath = id + '/app-release.apk';
    await storage.upload(outApk, objectPath);
    const size = fs.statSync(outApk).size;

    await queue.complete(id, {
      storage_path: objectPath,
      apk_size: size,
      signing_fingerprint: fp,
    });
    log('Completed');
  } catch (e) {
    const msg = String((e && e.message) || e);
    console.error('[' + id + '] FAILED: ' + msg);
    await queue.fail(id, msg).catch(() => {});
    throw e;
  } finally {
    fs.rmSync(path.join(workDir, id), { recursive: true, force: true });
    fs.rmSync(path.join(workDir, id + '.zip'), { force: true });
  }
}

module.exports = { build };
