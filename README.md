# ICE Project

Public workspace for the ICE web experience and backend API.

## Current Status

- `ice-backend`: Express API with PostgreSQL, Redis sessions, HMAC request signing, `/api/v1/equipment/bulk`, auth bootstrap, and Stripe webhook queue.
- `ice-web`: Next.js home/login UI with ICE glassmorphism styling and progressive cosmetic preview.
- `ice-client-fabric`: Placeholder only. The Minecraft client implementation is handled separately.
- `ice-launcher`: Placeholder only. Launcher integration is handled separately.

## Architecture Rule

PostgreSQL and the ICE backend are the single source of truth for identity, purchases, cosmetics, and equipment. The launcher/client may only keep temporary caches derived from the API.

## Scope

This repository does not define the final Minecraft client version matrix. Support for legacy and modern Minecraft versions belongs to the client/launcher implementation track.

## Run Locally

Requirements:

- Node.js 20+
- npm
- PostgreSQL
- Redis

### 1. Web

```powershell
cd ice-web
npm install
copy .env.example .env.local
npm run dev
```

Open:

```text
http://localhost:3000
```

The home page can run without the backend. Login and account flows require `ice-backend` running on port `3001`.

### 2. Backend

```powershell
cd ice-backend
npm install
copy .env.example .env
```

Edit `ice-backend/.env` with local PostgreSQL, Redis, JWT, and Stripe test values.

Create the database schema:

```powershell
psql "<DATABASE_URL>" -f init_schema.sql
```

Start the API:

```powershell
npm run dev
```

API health check:

```text
http://localhost:3001/health
```

### 3. Webhook Load Test

Run this only after PostgreSQL and Redis are configured:

```powershell
cd ice-backend
npm run test:webhook-load
```

## Internal Project Docs

These files are part of the technical handoff for collaborators:

- `.skill/agents.md`
- `.skill/skills.md`
- `ice-backend/architecture_contract.md`
- `ice-backend/networking_protocol.md`
