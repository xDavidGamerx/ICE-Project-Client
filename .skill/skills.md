# ICE Project Skills Context

Este archivo documenta las habilidades y directivas tecnicas del proyecto ICE Client.

## Directivas Tecnicas
1. **DB Optimization:** Uso de "Nullable integers" para esquemas de cosmeticos en PostgreSQL para optimizar velocidad de lectura in-game.
2. **Security:** Implementacion de authlib-injector para prevenir suplantacion de identidad en usuarios No-Premium mediante firmas criptograficas genuinas.
3. **Performance:** Integracion mandatoria de Sodium, Lithium y Starlight en el cliente Fabric, reemplazando Optifine.
4. **Arquitectura Totalmente Centralizada:** La API y PostgreSQL son la unica fuente de verdad para identidad, compras, cosmeticos y equipamiento. Esta prohibido guardar datos de compra o equipamiento como estado local persistente en el launcher o en el cliente; cualquier cache local debe ser temporal, invalidable y derivada de la API.
5. **Peer Discovery Dual-Stack:** La presencia P2P debe ser compatible entre Fabric 1.8.8 y 1.21. Ambas versiones deben usar el mismo formato binario `ICE Hello`, canal `ice:presence`, magic number ICE y cooldown minimo de 10 segundos para evitar packet spam en servidores competitivos.
6. **Identity First:** La integracion de identidad y sesiones ICE tiene prioridad sobre Fabric. `ICE_SESSION_KEY` no se pasa por argumentos JVM ni archivos locales; se usa bootstrap token de un solo uso y Redis.
7. **Bulk Lookup Only:** La lectura publica de cosmeticos se hace por `POST /api/v1/equipment/bulk`, firmado con HMAC, `X-ICE-Instance-Id` y cacheado en Redis. Evitar GET individual por UUID en lobbies reales.
8. **Documentar Siempre:** Toda decision nueva, bloqueo, exito de fase o cambio de contrato debe quedar documentado en `.skill/agents.md`, `.skill/skills.md`, `architecture_contract.md` o `networking_protocol.md`.
9. **Optifine Legacy Aislado:** Optifine solo puede existir como perfil legacy 1.8.9 aislado y conservador. El stack moderno oficial sigue siendo Fabric + Sodium + Lithium + Starlight.

## Handoff Rapido
- **Ahora:** Backend identity + Home Next.js.
- **Hecho:** HMAC con instance binding, Redis sessions, bootstrap token, `/bulk`, Stripe webhook con BullMQ, SQL contract, Home, CosmeticPreview.
- **Falta:** Supabase/Railway, Redis real, Stripe test, `npm run test:webhook-load`, prueba de webhook idempotente, authlib-injector real.
- **Bloqueado:** Java/Fabric hasta aprobacion posterior.
- **Proxima fase recomendada:** infraestructura real + prueba end-to-end de auth/bootstrap/bulk/webhook.

