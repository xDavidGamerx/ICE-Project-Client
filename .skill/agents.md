# ICE Project Agents Context

Este archivo documenta los agentes y el contexto tecnologico del proyecto ICE Client.

## Stack Tecnologico Mandatorio
- **Frontend:** Next.js (Glassmorphism oscuro)
- **Base de Datos:** PostgreSQL
- **Version de Minecraft:** Fabric 1.8.8 / 1.21x
- **Autenticacion:** authlib-injector (Firmas genuinas para No-Premium)
- **Pagos:** Stripe API, Paypal.

## Identidad Visual
- **Estilo:** Glassmorphism oscuro
- **Fondo:** #00050f (opacidad 59%)
- **Acento:** #00C8FF
- **Hover:** #00A2FF

## Networking del Cliente
- **Peer Discovery Dual-Stack:** La logica de descubrimiento P2P debe funcionar en 1.8.8 y 1.21 con el mismo payload binario.
- **Legacy 1.8.8:** Usar `C17PacketCustomPayload` sobre el canal `ice:presence`.
- **Modern 1.21:** Usar `CustomPacketPayload` con `StreamCodec` sobre el canal `ice:presence`.
- **Interoperabilidad:** El mensaje `ICE Hello` debe tener exactamente los mismos bytes en ambas versiones para que 1.8.8 pueda leer paquetes de 1.21 y viceversa.
- **Anti-Spam:** El envio de presencia debe tener cooldown minimo de 10 segundos por jugador/servidor para evitar expulsiones por packet spam.

## Estado Actual del Proyecto
- **Fase Actual:** Backend identity + Home Next.js. El contrato de interfaz/datos esta aprobado para desarrollo backend.
- **Backend Implementado:** Express, PostgreSQL pool, JWT, bcrypt, Redis sessions, HMAC middleware con `X-ICE-Instance-Id`, `/api/v1/equipment/bulk`, Stripe webhook con BullMQ + transaccion `SERIALIZABLE`, `/api/auth/bootstrap`.
- **Web Implementada:** Home ICE inicial, login panel, `CosmeticPreview` con `next/dynamic`, skeleton y fallback low-memory.
- **Bloqueo Activo:** No programar Fabric/Java todavia. Fabric queda bloqueado hasta probar Redis/PostgreSQL/Stripe end-to-end y recibir aprobacion explicita.
- **Infra Pendiente:** Conectar PostgreSQL real (Supabase/Railway), Redis real y Stripe test; ejecutar `init_schema.sql`; correr `npm run test:webhook-load`; probar webhook idempotente. BullMQ ya esta integrado; en beta corre con `STRIPE_WEBHOOK_WORKER_CONCURRENCY=1`.

## Reglas Para Agentes Nuevos
- Leer primero `.skill/agents.md`, `.skill/skills.md`, `ice-backend/architecture_contract.md` y `ice-backend/networking_protocol.md`.
- No reinterpretar decisiones aprobadas salvo instruccion explicita del usuario.
- No cambiar el protocolo de red sin actualizar `networking_protocol.md`.
- No cambiar esquema, Redis sessions, auth, payments o gates sin actualizar `architecture_contract.md`.
- No tocar Java/Fabric hasta que el usuario indique que la Arquitecta autorizo esa fase.
- Si se toca auth, payments, Redis o networking, actualizar tambien `architecture_contract.md` o `networking_protocol.md`.
- Si se implementa una fase, agregar al final del turno un resumen de archivos modificados, verificaciones ejecutadas y riesgos pendientes.

## Comunicacion con la Arquitecta
- Para ahorrar tokens, pedir respuestas con formato corto: `Decision`, `Riesgos`, `Cambios exigidos`, `Bloqueos`, `Siguiente paso`.
- No pegar historiales completos si basta con citar el archivo actualizado y un resumen de 5-8 bullets.
- Si la Arquitecta aprueba o bloquea algo, registrar la decision en estos `.md` o en `architecture_contract.md` segun corresponda.
