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
