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
- [Go 1.26.5](https://go.dev/doc/install), matching `services/api/go.mod`
- [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) with Docker Compose, recommended for a new PC

Docker supplies isolated PostgreSQL 18, Valkey, and Caddy containers. If Docker is unavailable, install PostgreSQL 18, a Redis-compatible service such as Memurai or Valkey, and [Caddy](https://caddyserver.com/docs/install). The native Caddy binary must be at `%PLATFORM_TOOLS_ROOT%\caddy\caddy.exe`, which defaults to `D:\tools\caddy\caddy.exe`.

Do not install another PostgreSQL or Redis service on a PC that already runs GAP dependencies on `127.0.0.1:5432` and `127.0.0.1:6379`. AlumniCommons may share those processes, but it must use its own database and roles.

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
- keep `PLATFORM_URL=http://alumnicommons.localhost:3000` for direct Node.js development;
- choose an absolute durable `ASSET_STORAGE_ROOT` and include it in backups;
- enable `AUTH_OTP_DEV_ECHO` only on a private development machine.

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
docker compose --env-file .env -f infrastructure/compose/docker-compose.yml up -d postgres valkey
```

The first PostgreSQL container initialization creates the bootstrap database, the non-superuser runtime login, and the `app_runtime` role. On a native GAP PC, keep the existing PostgreSQL and Memurai services running and create the values named by `DB_NAME`, `DB_ADMIN_USER`, and `DB_USER` as separate AlumniCommons database/roles. The runtime login must be a member of `app_runtime`, remain `NOSUPERUSER NOBYPASSRLS`, and must not reuse GAP credentials.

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
Push-Location services/api
go run ./cmd/migrate reset
Pop-Location
Remove-Item Env:DEVELOPMENT_RESET_DATABASE
```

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

Open `http://alumnicommons.localhost:3000` in development. `http://localhost:3000` is the explicit Platform alias. In development the launcher owns only the Node.js process; `platform stop` deliberately leaves PostgreSQL running. The production-mode local command owns the Go API, web server, and native proxy processes and also leaves external PostgreSQL and Valkey/Memurai services running.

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

The dump contains private application data. Move it through encrypted storage and verify the SHA-256 value after copying. Copy Media Library bytes from `ASSET_STORAGE_ROOT` as a separate directory while the application is stopped. Transfer `.env` only through a secure secret channel; do not place it beside the source code in GitHub.

## Restore on the new PC

Install prerequisites, clone the repository, configure `.env`, start PostgreSQL/Valkey, and create the empty AlumniCommons database plus required roles first. Do not restore into a GAP database or any non-empty database.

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

Restore the Media Library directory to the exact `ASSET_STORAGE_ROOT`, run `node tools/platform.mjs doctor`, and start the stack. A restored dump retains its canonical Site URLs. Before first start, ensure `PLATFORM_URL` exactly equals the active primary root Site URL stored in the restored database; for direct Node.js development it is `http://alumnicommons.localhost:3000`.

## Final verification

```powershell
node tools/platform.mjs doctor
npm start
platform status
```

Verify the Platform page, login, Posts, Media, Categories, Tags, Settings, and a Bangla `/bn/` permalink. Keep the old database and Media Library backup until the new PC passes these checks and its backup has been tested.
