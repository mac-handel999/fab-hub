'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const cfg = require('./config');

function keytool() {
  const jh = process.env.JAVA_HOME;
  return jh ? path.join(jh, 'bin', 'keytool') : 'keytool';
}

function apksigner() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) throw new Error('ANDROID_HOME is required for signing');
  const bt = path.join(sdk, 'build-tools');
  const versions = fs.readdirSync(bt).sort().reverse();
  for (const v of versions) {
    const p = path.join(bt, v, 'apksigner');
    if (fs.existsSync(p)) return p;
  }
  throw new Error('apksigner not found under ' + bt);
}

function ensureKeystore(log) {
  if (fs.existsSync(cfg.keystorePath)) return;
  if (!cfg.keystorePass || !cfg.keyPass) throw new Error('APK_KEYSTORE_PASS and APK_KEY_PASS are required to create a keystore');
  fs.mkdirSync(path.dirname(cfg.keystorePath), { recursive: true });
  execFileSync(keytool(), [
    '-genkeypair', '-keystore', cfg.keystorePath,
    '-storepass', cfg.keystorePass, '-keypass', cfg.keyPass,
    '-alias', cfg.keyAlias, '-keyalg', 'RSA', '-keysize', '2048',
    '-validity', '10000', '-dname', 'CN=Fab Hub, O=Fab Hub, C=US',
  ], { stdio: 'ignore' });
  if (log) log('Created signing keystore');
}

function sign(unsignedApk, outApk, log) {
  ensureKeystore(log);
  execFileSync(apksigner(), [
    'sign', '--ks', cfg.keystorePath,
    '--ks-pass', 'pass:' + cfg.keystorePass,
    '--ks-key-alias', cfg.keyAlias,
    '--key-pass', 'pass:' + cfg.keyPass,
    '--out', outApk, unsignedApk,
  ], { stdio: 'inherit' });
  if (log) log('Signed ' + path.basename(outApk));
  return outApk;
}

function verifyFingerprint(apk) {
  const out = execFileSync(apksigner(), ['verify', '--print-certs', apk], { encoding: 'utf8' });
  const m = out.match(/SHA-256 digest:\s*([0-9a-f]+)/i);
  return m ? m[1].toLowerCase() : null;
}

module.exports = { sign, verifyFingerprint, ensureKeystore };