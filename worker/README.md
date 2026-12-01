# Fab Hub APK Worker

Compiles, signs and verifies **real, signed Android APKs** from a fixed Kotlin
WebView template. Compilation runs **only here** — never in a Vercel function or
the browser.

```
Fab Hub frontend → Vercel API → apk_builds queue → this worker → Supabase Storage
```

## Requirements (worker host)

- Node.js ≥ 18
- Java JDK 17
- Android SDK (platform 34 + build-tools) with `ANDROID_HOME` set
- Gradle 8.x on `PATH` (or set `GRADLE_BIN`)
- Accepted Android SDK licenses (`sdkmanager --licenses`)

## Quick Start (Local)

```bash
cd worker
cp .env.example .env      # fill in Supabase + signing values
npm install
npm start
```

The worker polls `apk_builds` for `queued` rows, claims one, then runs the
stages: prepare → configure → compile → sign → verify → upload → complete.
Progress and a build log are written back to the row; the signed APK is stored
in the private `apk-builds` bucket at `<jobId>/app-release.apk`.

## Signing

`APK_KEYSTORE_PATH` is created on first run from `APK_KEYSTORE_PASS` /
`APK_KEY_PASS` if missing. Keep the keystore **out of git** and stable: changing
it breaks update compatibility for already-installed apps. The signing SHA-256
fingerprint is stored on the build row.

## Template

`template/` is the fixed Android project. The worker copies it per job and
substitutes `__TOKEN__` placeholders (package id, colors, WebView flags, source
URL or local `assets/`). Uploaded static sites are extracted into
`app/src/main/assets/` and served with `WebViewAssetLoader`
(`https://appassets.androidplatform.net/assets/…`). Unsafe archive paths
(ZIP Slip) and size/count limits are enforced again on the worker.

## Security

- No secrets in the repo; everything comes from env / a secrets manager.
- Uploaded files are data only — never executed as Gradle/shell scripts.
- The WebView bridge is minimal and permissions are requested at runtime.
- APKs are signed and verified (`apksigner verify`) before upload.

## Android App Security Features

The generated APK includes:

1. **First-run notice** — Shows the site's domain on first launch.
2. **About menu** — Permanently displays the domain, version, and package ID.
3. **Report link** — Users can flag malicious apps; flags the domain for review.
4. **Safe Browsing check** — Optional Google Safe Browsing API integration (set `SAFE_BROWSING_KEY`).
5. **Domain blocklist** — Optional remote blocklist (set `BLOCKLIST_URL`) that disables blocked apps.

## Environment Variables

All configuration comes from environment variables. Copy `.env.example` to `.env` and fill in:

| Variable | Required | Description |
|----------|----------|-------------|
| `SUPABASE_URL` | Yes | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Service role key (never expose to client) |
| `APK_BUCKET` | No | Storage bucket name (default: `apk-builds`) |
| `WORKER_POLL_MS` | No | Poll interval ms (default: 5000) |
| `BUILD_TIMEOUT_MS` | No | Gradle build timeout ms (default: 900000) |
| `WORKER_WORKDIR` | No | Working directory (default: `./work`) |
| `GRADLE_BIN` | No | Gradle binary (default: `gradle`) |
| `ANDROID_HOME` | Yes | Android SDK path |
| `JAVA_HOME` | Yes | JDK 17 path |
| `APK_KEYSTORE_PATH` | No | Keystore file path (default: `./secrets/fabhub.keystore`) |
| `APK_KEYSTORE_PASS` | Yes* | Keystore password (*required to create keystore) |
| `APK_KEY_ALIAS` | No | Key alias (default: `fabhub`) |
| `APK_KEY_PASS` | Yes* | Key password (*required to create keystore) |
| `ZIP_MAX_FILES` | No | Max files in uploaded ZIP (default: 500) |
| `ZIP_MAX_BYTES` | No | Max uncompressed bytes (default: 20971520 = 20 MB) |
| `ZIP_ALLOWED_EXT` | No | Comma-separated allowed extensions |
| `SAFE_BROWSING_KEY` | No | Google Safe Browsing API key (optional) |
| `REPORT_URL` | No | Report endpoint URL (optional) |
| `BLOCKLIST_URL` | No | Blocklist text file URL (optional) |

## Docker

```dockerfile
# Dockerfile
FROM node:20-slim

# Install JDK 17
RUN apt-get update && apt-get install -y openjdk-17-jdk-headless wget unzip && rm -rf /var/lib/apt/lists/*

# Install Android SDK
ENV ANDROID_HOME=/opt/android-sdk
ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
RUN mkdir -p $ANDROID_HOME/cmdline-tools && \
    wget -q https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip -O /tmp/cmdline-tools.zip && \
    unzip -q /tmp/cmdline-tools.zip -d $ANDROID_HOME/cmdline-tools && \
    mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest && \
    rm /tmp/cmdline-tools.zip

ENV PATH=$PATH:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools

# Accept licenses and install platform 34 + build-tools
RUN yes | sdkmanager --licenses && \
    sdkmanager "platforms;android-34" "build-tools;34.0.0"

# Install Gradle
RUN wget -q https://services.gradle.org/distributions/gradle-8.5-bin.zip -O /tmp/gradle.zip && \
    unzip -q /tmp/gradle.zip -d /opt && \
    mv /opt/gradle-8.5 /opt/gradle && \
    rm /tmp/gradle.zip
ENV GRADLE_BIN=/opt/gradle/bin/gradle

WORKDIR /app
COPY worker/package*.json ./
RUN npm ci --omit=dev
COPY worker/ ./

CMD ["npm", "start"]
```

Build and run:

```bash
docker build -t fabhub-apk-worker -f worker/Dockerfile .
docker run --env-file worker/.env fabhub-apk-worker
```

For production, use a secrets manager (Docker secrets, HashiCorp Vault, AWS Secrets Manager, etc.) instead of `--env-file`.

## Supabase Storage Bucket Settings

In Supabase Dashboard → Storage → `apk-builds` bucket → Settings:

- **File size limit**: 25 MB (covers APK + source ZIP)
- **Allowed MIME types**: `application/zip`, `application/vnd.android.package-archive`
- **Public**: No (private bucket)

The worker enforces stricter limits via `ZIP_MAX_FILES`, `ZIP_MAX_BYTES`, and `ZIP_ALLOWED_EXT`.

## Database Schema

Run `supabase/apk_builds.sql` in the Supabase SQL editor. The table uses RLS but the worker uses the service role key (bypasses RLS). The API always scopes queries by `user_id` (device UID).

## API Endpoints (Consolidated)

All APK routes are under `/api/apk/` via a single catch-all function (`api/apk/[...path].js`):

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/apk/build` | Queue a new build |
| POST | `/api/apk/upload` | Get signed upload URL for ZIP |
| GET | `/api/apk/status?jobId=` | Build status/progress |
| GET | `/api/apk/history` | List user's builds |
| GET | `/api/apk/download?jobId=` | Signed APK download URL |
| DELETE | `/api/apk/job?jobId=` | Delete build + artifacts |

Total Vercel functions: **8** (well under Hobby's 12-function limit).

## Rate Limits

- Per device (UID): 10 builds/hour
- Per IP (hashed): 20 builds/hour
- Global concurrent builds: 3

Ownership is enforced on all read/delete endpoints (`user_id === uid`). Non-owned jobs return 404.

## Package ID Policy

All package IDs must start with `app.fabhub.` (e.g., `app.fabhub.myapp`). Reserved prefixes (`com.google.`, `com.android.`, `android.`) are rejected. This ensures update compatibility under the single Fab Hub signing key.

## Testing Checklist

1. Set Supabase env vars in `.env`
2. Start worker locally: `cd worker && npm start`
3. Deploy Vercel (or run `vercel dev`)
4. Build a small site (e.g., your own project)
5. Download APK, install on real Android phone
6. Verify: first-run notice shows domain, About menu works, Report link works
7. Expect Play Protect warning (unknown developer)

## Troubleshooting

- **Gradle fails**: Check `ANDROID_HOME`, `JAVA_HOME`, accepted licenses.
- **Signing fails**: Verify keystore passwords, key alias.
- **Upload fails**: Check Supabase bucket permissions, service role key.
- **Worker doesn't claim jobs**: Verify `apk_builds` table has `queued` rows, check Supabase URL/key.