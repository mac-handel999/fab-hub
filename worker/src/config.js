'use strict';

// All configuration comes from the environment. Never hardcode secrets.
function req(name) {
  const v = process.env[name];
  if (!v) throw new Error('Missing required env var: ' + name);
  return v;
}

module.exports = {
  supabaseUrl: process.env.SUPABASE_URL || '',
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  bucket: process.env.APK_BUCKET || 'apk-builds',

  pollMs: Number(process.env.WORKER_POLL_MS || 5000),
  buildTimeoutMs: Number(process.env.BUILD_TIMEOUT_MS || 15 * 60 * 1000),
  workRoot: process.env.WORKER_WORKDIR || './work',
  gradleBin: process.env.GRADLE_BIN || 'gradle',

  keystorePath: process.env.APK_KEYSTORE_PATH || './secrets/fabhub.keystore',
  keystorePass: process.env.APK_KEYSTORE_PASS || '',
  keyAlias: process.env.APK_KEY_ALIAS || 'fabhub',
  keyPass: process.env.APK_KEY_PASS || '',

  // ZIP upload limits (enforced server-side in worker)
  zipMaxFiles: Number(process.env.ZIP_MAX_FILES || 500),
  zipMaxBytes: Number(process.env.ZIP_MAX_BYTES || 20 * 1024 * 1024),
  zipAllowedExt: (process.env.ZIP_ALLOWED_EXT || 'html,htm,css,js,json,png,jpg,jpeg,gif,svg,webp,ico,woff,woff2,ttf,eot,map,txt,xml,wasm').split(',').map(s => s.trim().toLowerCase()),

  requireSecrets() {
    if (!this.supabaseUrl || !this.serviceKey) {
      throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
    }
  },
};