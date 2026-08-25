---
type: Installation and Transfer Guide
title: AlumniCommons Installation and PC Transfer
status: implemented
---

# Installation and PC transfer

This guide installs AlumniCommons on Windows, gives every development Site a deterministic local address, and transfers an existing development database without putting private data or secrets in GitHub. A clean-machine run is still required before this guide can be marked `verified`.

## What belongs in GitHub

Commit source code, migrations, deterministic seed data, `.env.example`, and this guide. Never commit `.env`, PostgreSQL dumps, Media Library bytes, session data, logs, build output, or tool caches. Transfer those private artifacts separately over encrypted storage.

## Required versions

Install these from their official distributions:

- [Git for Windows](https://git-scm.com/download/win)
- [Node.js 24](https://nodejs.org/en/download), matching `.nvmrc`; Node supplies Corepack
- [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) with Docker Compose, recommended for a new PC

Docker supplies one isolated PostgreSQL 18 container. If Docker is unavailable, install PostgreSQL 18 locally.

Do not install another PostgreSQL service on a PC that already runs GAP dependencies on `127.0.0.1:5432`. AlumniCommons may share that process, but it must use its own database and roles.

## Clone and configure

Open PowerShell:

```powershell
git clone https://github.com/imskriaz/platform.git
Set-Location platform
Copy-Item .env.example .env
corepack enable
corepack pnpm install --frozen-lockfile
```

Edit `.env` before starting anything:

- replace `DB_ADMIN_PASSWORD`, `DB_PASSWORD`, and `AUTH_OTP_PEPPER` with different long random values;
- keep `DATABASE_URL` and `MIGRATION_DATABASE_URL` synchronized with those values;
- keep `DB_BIND_ADDRESS=127.0.0.1` and `DB_PORT` aligned with the host and port in those connection URLs;
- keep `PLATFORM_URL=https://new.alumnicommons.com`, the canonical Platform Site URL;
- keep `MARKETPLACE_URL=https://market.alumnicommons.com` without a port, set the private listener to `MARKETPLACE_HOST=127.0.0.1` and `MARKETPLACE_PORT=3010`, and proxy the public host to that localhost listener;
- start the central service independently with `pnpm marketplace:start`; the main `pnpm start` and `pnpm dev` commands do not launch it or reserve its memory and database pool;
- choose separate absolute durable `ASSET_STORAGE_ROOT` and `PACKAGE_STORAGE_ROOT` directories and include both in backups;
- enable `AUTH_OTP_DEV_ECHO` only on a private development machine;
- replace `NOTIFICATION_REQUEST_HASH_KEY` with an independent secret of at least 32 characters;
- replace both notification key-ring examples with different random 32-byte base64url keys, keep their current-key identifiers synchronized, and retain retired keys for the rotation windows described in Operations;
- replace `NOTIFICATION_PROVIDER_ORIGINS` with the exact comma-separated HTTPS origins used by configured API providers.
- install the reviewed `WhatsApp Web` community package from Marketplace, perform the required controlled restart, and activate it at Platform or Network scope before linking a device; linking is available only from that scope's Notification delivery settings and uses a short-lived QR or pairing code;
- treat the linked-device driver as an unofficial WhatsApp Web integration whose availability may change. Use it only for messages recipients agreed to receive, and use an approved HTTP provider when an official SLA or high-volume delivery is required.

Generate a 32-byte secret in PowerShell without copying a shared example password:

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower()
```

## Local Site domains

The development seed uses reserved `.localhost` names and HTTP. They never need public DNS or a TLS certificate:

```text
127.0.0.1 alumnicommons.localhost
127.0.0.1 my.tecnaa.localhost
127.0.0.1 www.tecnaa.localhost
127.0.0.1 my.ateb.localhost
127.0.0.1 www.ateb.localhost
::1 alumnicommons.localhost
::1 my.tecnaa.localhost
::1 www.tecnaa.localhost
::1 my.ateb.localhost
::1 www.ateb.localhost
```

Modern browsers resolve `*.localhost` to loopback automatically. For deterministic resolution in every Windows tool, open Notepad as Administrator, add the block to `C:\Windows\System32\drivers\etc\hosts`, save it without a file extension, then run:

```powershell
ipconfig /flushdns
```

Production uses the real canonical Site domains with HTTPS. Never place a production domain in the local hosts file.

## Start infrastructure

Recommended Docker setup:

```powershell
docker compose --env-file .env -f infrastructure/compose/docker-compose.yml up -d postgres
```

The first PostgreSQL container initialization creates the bootstrap database, the non-superuser runtime login, and the `app_runtime` role. On a native PC, keep the existing PostgreSQL service running and create the values named by `DB_NAME`, `DB_ADMIN_USER`, and `DB_USER` as separate AlumniCommons database/roles. The runtime login must be a member of `app_runtime`, remain `NOSUPERUSER NOBYPASSRLS`, and must not reuse other application credentials.

Confirm prerequisites before changing the database:

```powershell
node tools/platform.mjs doctor
```

## Initialize a fresh development database

The following reset is destructive and is allowed only for a new or disposable AlumniCommons development database. It refuses protected PostgreSQL databases and refuses a database name that does not exactly match the confirmation value.

Load `.env` into the current PowerShell process:

```powershell
foreach ($line in Get-Content .env) {
    if ($line -match '^([A-Z][A-Z0-9_]*)=(.*)$') {
        Set-Item -Path "Env:$($matches[1])" -Value $matches[2]
    }
}
$env:DEVELOPMENT_RESET_DATABASE = $env:DB_NAME
```

Apply the authoritative migration and deterministic development seed:

```powershell
corepack pnpm --filter @alumnicommons/api db:reset
Remove-Item Env:DEVELOPMENT_RESET_DATABASE
```

Applied migration files are immutable. Add a new numbered migration for every
later schema change. The runner validates the complete applied history before it
writes anything, including renamed, edited, deleted, and out-of-order files.

For a disposable local database, development startup can recover from migration
history drift by rebuilding and reseeding the database. This remains off unless
both settings are explicit in `.env`:

```dotenv
DEVELOPMENT_MIGRATION_RECOVERY=reset
DEVELOPMENT_RESET_DATABASE=alumnicommons_platform
```

The confirmation database name must exactly match the connected database, and
automatic recovery refuses to run unless `NODE_ENV=development` and PostgreSQL
is reached through a loopback address. Production startup always fails closed
on migration drift.

## Run AlumniCommons

Production-mode local stack:

```powershell
npm start
```

Development mode with one Next.js Node.js process and PostgreSQL:

```powershell
npm run dev
```

The first successful start installs the user-level `platform` and `pnpm` command shims. Open a new terminal before using them:

```powershell
platform status
platform logs
platform stop
platform doctor
```

Open `http://alumnicommons.localhost:3000` or `http://localhost:3000` for direct development. Both are explicit aliases of canonical `https://new.alumnicommons.com`; all local Sites share the one Node.js listener on port `3000`. The launcher owns one Node.js process; `platform stop` deliberately leaves PostgreSQL running.

## Export an existing database

Stop AlumniCommons application processes so the dump represents a clear handoff point. PostgreSQL may remain running:

```powershell
platform stop
```

Load `.env` as shown above, create a private transfer directory outside the repository, and produce a compressed PostgreSQL custom-format dump:

```powershell
New-Item -ItemType Directory -Force D:\AlumniCommons-Transfer | Out-Null
$env:PGPASSWORD = $env:DB_ADMIN_PASSWORD
pg_dump `
    --host=127.0.0.1 `
    --port=5432 `
    --username=$env:DB_ADMIN_USER `
    --dbname=$env:DB_NAME `
    --format=custom `
    --compress=9 `
    --no-owner `
    --file=D:\AlumniCommons-Transfer\alumnicommons_platform.dump
Remove-Item Env:PGPASSWORD
Get-FileHash D:\AlumniCommons-Transfer\alumnicommons_platform.dump -Algorithm SHA256
```

The dump contains private application data. Move it through encrypted storage and verify the SHA-256 value after copying. Copy Media Library bytes from `ASSET_STORAGE_ROOT` and Marketplace artifacts and installed releases from `PACKAGE_STORAGE_ROOT` as separate directories while the application is stopped. Transfer `.env` only through a secure secret channel; do not place it beside the source code in GitHub.

## Restore on the new PC

Install prerequisites, clone the repository, configure `.env`, start PostgreSQL, and create the empty AlumniCommons database plus required roles first. Do not restore into a GAP database or any non-empty database.

```powershell
foreach ($line in Get-Content .env) {
    if ($line -match '^([A-Z][A-Z0-9_]*)=(.*)$') {
        Set-Item -Path "Env:$($matches[1])" -Value $matches[2]
    }
}
$env:PGPASSWORD = $env:DB_ADMIN_PASSWORD
foreach ($section in @('pre-data', 'data', 'post-data')) {
    pg_restore `
        --host=127.0.0.1 `
        --port=5432 `
        --username=$env:DB_ADMIN_USER `
        --dbname=$env:DB_NAME `
        --section=$section `
        --exit-on-error `
        --no-owner `
        D:\AlumniCommons-Transfer\alumnicommons_platform.dump
    if ($LASTEXITCODE -ne 0) {
        throw "Database restore failed in section $section"
    }
}
Remove-Item Env:PGPASSWORD
```

Restore the Media Library directory to the exact `ASSET_STORAGE_ROOT` and Marketplace package storage to the exact `PACKAGE_STORAGE_ROOT`, run `node tools/platform.mjs doctor`, and start the stack. A restored dump retains its canonical Site URLs. Before first start, ensure `PLATFORM_URL` exactly equals the available primary root Site URL stored in the restored database. The current canonical value is `https://new.alumnicommons.com`; local development authorities remain aliases rather than replacement Platform URLs.

## Final verification

```powershell
node tools/platform.mjs doctor
npm start
platform status
```

Verify the Platform page, login, Posts, Media, Categories, Tags, Settings, and a Bangla `/bn/` permalink. Keep the old database and Media Library backup until the new PC passes these checks and its backup has been tested.
