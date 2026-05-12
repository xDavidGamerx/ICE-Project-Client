# ICE Final Interface and Data Contract

Estado: contrato de interfaz y datos aprobado para desarrollo backend. Java/Fabric sigue bloqueado hasta aprobar pruebas end-to-end con Redis/PostgreSQL/Stripe reales.

Handoff actual:

- Implementado: JWT, bcrypt, Redis sessions, bootstrap token, HMAC middleware, `/api/v1/equipment/bulk`, Stripe webhook, Home Next.js y `CosmeticPreview`.
- Pendiente: conectar Supabase/Railway, Redis real y Stripe test; ejecutar `init_schema.sql`; correr `npm run test:webhook-load`; demostrar webhook idempotente; integrar authlib-injector real.
- Prohibido por ahora: iniciar Java/Fabric, cambiar `ICE Hello`, cambiar `/bulk` o pasar `ICE_SESSION_KEY` por argumentos JVM/archivos locales.

## 1. Principios No Negociables

- PostgreSQL y `ice-backend` son la unica fuente de verdad para identidad, compras, ownership y equipamiento.
- El launcher y el cliente Minecraft no guardan compras ni equipamiento como estado local persistente.
- Optifine queda fuera del stack oficial. El stack soportado es Fabric + Sodium + Lithium + Starlight.
- El render in-game siempre prioriza FPS. Estados `PENDING`, `FAILED` o `NOT_FOUND` se renderizan Vanilla.
- Los assets se validan antes de decodificar. Ningun asset remoto puede tocar el main/render thread sin pasar por limites de tamano, hash y dimensiones.

## 2. Esquema SQL Final

El esquema debe ejecutarse con migraciones idempotentes. Las tablas de pagos usan constraints unicos para tolerar reintentos de Stripe/PayPal sin duplicar compras.

```sql
CREATE TABLE IF NOT EXISTS players (
    id SERIAL PRIMARY KEY,
    username VARCHAR(16) NOT NULL UNIQUE,
    uuid_type VARCHAR(10) NOT NULL CHECK (uuid_type IN ('PREMIUM', 'ICE')),
    player_uuid UUID NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    session_hash VARCHAR(64),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cosmetic_assets (
    id SERIAL PRIMARY KEY,
    cosmetic_type VARCHAR(24) NOT NULL CHECK (cosmetic_type IN ('HAT', 'WING', 'CAPE', 'SHIRT', 'PANTS', 'SHOES')),
    display_name VARCHAR(80) NOT NULL,
    asset_key VARCHAR(120) NOT NULL UNIQUE,
    model_url TEXT NOT NULL,
    texture_url TEXT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2097152),
    width INTEGER NOT NULL CHECK (width > 0 AND width <= 1024),
    height INTEGER NOT NULL CHECK (height > 0 AND height <= 1024),
    asset_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS player_cosmetic_ownership (
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    cosmetic_id INTEGER NOT NULL REFERENCES cosmetic_assets(id) ON DELETE RESTRICT,
    provider_payment_id TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (player_id, cosmetic_id)
);

CREATE TABLE IF NOT EXISTS player_cosmetics (
    player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    hat_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    wing_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    cape_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    shirt_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    pants_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    shoes_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (hat_id IS NULL OR hat_id <> wing_id)
);

CREATE TABLE IF NOT EXISTS payment_events (
    id SERIAL PRIMARY KEY,
    provider VARCHAR(24) NOT NULL CHECK (provider IN ('STRIPE', 'PAYPAL')),
    provider_event_id TEXT NOT NULL UNIQUE,
    payment_intent_id TEXT NOT NULL,
    player_uuid UUID NOT NULL REFERENCES players(player_uuid) ON DELETE RESTRICT,
    event_type VARCHAR(80) NOT NULL,
    provider_created_at BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL,
    raw_event JSONB NOT NULL,
    processed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_players_player_uuid ON players(player_uuid);
CREATE INDEX IF NOT EXISTS idx_player_cosmetics_player_id ON player_cosmetics(player_id);
CREATE INDEX IF NOT EXISTS idx_ownership_player_id ON player_cosmetic_ownership(player_id);
CREATE INDEX IF NOT EXISTS idx_assets_type ON cosmetic_assets(cosmetic_type);
CREATE INDEX IF NOT EXISTS idx_payment_events_intent_created
    ON payment_events(payment_intent_id, provider_created_at DESC);
```

Nota: el `CHECK (hat_id IS NULL OR hat_id <> wing_id)` es solo ejemplo de constraint local y puede retirarse si los IDs son globales por tabla. La validacion fuerte de slot/tipo debe realizarse en backend antes de equipar.

## 3. Registro y Fila Inicial Atomica

El registro de usuario debe ocurrir en una sola transaccion:

1. Validar username/password.
2. Generar `player_uuid` v4.
3. Hashear password con bcrypt.
4. Insertar `players`.
5. Insertar fila inicial en `player_cosmetics`.
6. Commit.

`BCRYPT_ROUNDS` es obligatorio y debe ser `>= 12`; el backend debe fallar al arrancar si es menor.

## 4. Stripe/PayPal Webhooks

El webhook nunca confia en el frontend. El flujo transaccional es:

1. Verificar firma del provider (`STRIPE_WEBHOOK_SECRET` o equivalente PayPal).
2. Extraer `provider_event_id`, `payment_intent_id`, `player_uuid`, `cosmetic_id`.
3. Abrir transaccion PostgreSQL con `BEGIN ISOLATION LEVEL SERIALIZABLE`.
4. Hacer check-before-write por `payment_intent_id` y `provider_created_at`; ignorar eventos antiguos si ya existe un evento mas reciente.
5. Insertar en `payment_events`.
6. Si `provider_event_id` ya existe, responder `200` sin reprocesar.
7. Insertar en `player_cosmetic_ownership` con `ON CONFLICT DO NOTHING`.
8. Si la compra incluye equipamiento inmediato, actualizar `player_cosmetics`.
9. Commit.
10. Invalidar Redis para `equipment:{player_uuid}` despues del commit.

Si Redis falla despues del commit, el webhook debe registrar el fallo y encolar invalidacion/retry. La base de datos prevalece sobre Redis.

Si PostgreSQL devuelve `40001 serialization_failure`, el backend puede reintentar el procesamiento hasta 3 veces. La idempotencia sigue protegida por `payment_events.provider_event_id UNIQUE` y `player_cosmetic_ownership PRIMARY KEY (player_id, cosmetic_id)`.

Prueba de carga exigida:

- Script: `npm run test:webhook-load`.
- Simula 50 eventos `payment_intent.succeeded` concurrentes para el mismo `player_uuid`.
- Requiere PostgreSQL real con `init_schema.sql` aplicado.
- El objetivo es validar que `SERIALIZABLE`, constraints unicos y retry controlado mantienen ownership/equipment consistente bajo concurrencia.

Nota de cola financiera:

- Implementado: el endpoint de Stripe valida la firma y encola el evento en BullMQ (`ice-stripe-webhooks`) para responder rapido a Stripe.
- Implementado: el worker procesa la escritura fuera del request HTTP, con `STRIPE_WEBHOOK_WORKER_CONCURRENCY=1` por defecto para serializar el flujo financiero durante beta.
- El job de BullMQ usa lock renovable interno mientras el worker esta activo; no se acepta un margen estatico como unica defensa. Si se escala a multiples workers, cualquier lock por jugador/pago debe renovarse por heartbeat y liberarse en `finally`.
- El worker hace check-before-write contra `payment_events` por `payment_intent_id` y `event.created` para ignorar eventos antiguos que lleguen despues de eventos mas recientes.
- `SERIALIZABLE` + retry + script de carga siguen siendo el gate minimo de validacion en infra real.

## 5. Bulk Equipment Lookup

El lookup publico uno a uno queda deprecado. El cliente debe agrupar UUIDs descubiertos via P2P durante una ventana aproximada de 500ms.

```http
POST /api/v1/equipment/bulk HTTP/1.1
X-ICE-Client-Brand: ICE-1.21
X-ICE-Session-Id: <session-id>
X-ICE-Instance-Id: <instance-id>
X-ICE-Timestamp: 1710000000
X-ICE-Nonce: <random-uuid>
X-ICE-Signature: <hex-hmac-sha256>
Content-Type: application/json

{
  "uuids": [
    "00000000-0000-4000-8000-000000000000"
  ]
}
```

Reglas:

- Maximo 100 UUIDs por request.
- Deduplicar UUIDs antes de consultar Redis/PostgreSQL.
- Rechazar UUIDs invalidos.
- Rechazar bodies mayores al limite definido por backend.
- Exigir firma HMAC valida.
- Rate limit por IP, `session_id`, `player_uuid` resuelto desde Redis y endpoint.
- WAF con Token Bucket dedicado para `/api/v1/equipment/bulk`.
- Si el limite por `session_id` o `player_uuid` se excede, el backend revoca inmediatamente `ice_session:{session_id}` y borra la utilidad de la `ICE_SESSION_KEY`.

Respuesta:

```json
{
  "results": [
    {
      "playerUuid": "00000000-0000-4000-8000-000000000000",
      "status": "FOUND",
      "equipment": {
        "hat": {
          "id": 1,
          "assetKey": "hat.ice_crown",
          "modelUrl": "https://cdn.ice.example/models/hat/ice_crown.v1.json",
          "textureUrl": "https://cdn.ice.example/textures/hat/ice_crown.v1.png",
          "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
          "sizeBytes": 180000,
          "width": 512,
          "height": 512,
          "version": 1
        },
        "wing": null,
        "cape": null,
        "shirt": null,
        "pants": null,
        "shoes": null
      }
    }
  ],
  "missing": [
    "11111111-1111-4111-8111-111111111111"
  ]
}
```

El backend debe resolver desde Redis primero:

- Key: `equipment:{player_uuid}`
- TTL recomendado: 300 segundos.
- Cache-hit ratio objetivo antes de Fabric: mayor a 90% bajo prueba de 500 RPS.
- PostgreSQL solo se consulta para misses.

Consulta SQL esperada para misses:

```sql
SELECT
    p.player_uuid,
    pc.hat_id,
    pc.wing_id,
    pc.cape_id,
    pc.shirt_id,
    pc.pants_id,
    pc.shoes_id
FROM players p
LEFT JOIN player_cosmetics pc ON pc.player_id = p.id
WHERE p.player_uuid = ANY($1::uuid[]);
```

## 6. Request Signing HMAC

El cliente firma:

```text
METHOD + "\n" +
PATH + "\n" +
SHA256(body) + "\n" +
timestamp + "\n" +
nonce + "\n" +
client_brand + "\n" +
instance_id
```

El backend valida:

1. Leer `X-ICE-Session-Id`.
2. Leer `X-ICE-Instance-Id`.
3. Buscar en Redis `ice_session:{session_id}`.
4. Rechazar si no existe, expiro o esta revocada.
5. Obtener `ICE_SESSION_KEY`, `player_uuid`, `client_brand` e `instanceId` desde Redis.
6. Comparar `client_brand` Redis vs header.
7. Comparar `instanceId` Redis vs header.
8. Validar timestamp con ventana corta de 30-60s.
9. Guardar nonce con `SET NX` y TTL igual a la ventana.
10. Recalcular HMAC SHA256.
11. Comparar con `timingSafeEqual`.

Si `X-ICE-Instance-Id` no coincide con Redis, el backend responde `ice_session_revoked`, llama revocacion activa y elimina todos los nonces `ice_nonce:{session_id}:*`. Este evento se trata como intento de clonacion/spoofing de instancia, no como error recuperable.

Drift de timestamp:

- La ventana HMAC por defecto es 60 segundos.
- Si el timestamp queda fuera de rango, el backend responde `hmac_timestamp_out_of_range` e incluye `serverTime`.
- El launcher/cliente debe consultar `GET /api/auth/time` al iniciar sesion y calcular un offset local en memoria.
- El cliente firma usando `adjustedTimestamp = localEpochSeconds + serverOffsetSeconds`.
- El offset nunca se guarda en disco; se recalcula por sesion.
- No se aumenta la ventana HMAC para compensar relojes rotos, porque eso debilita la defensa anti-replay.
- Si una peticion recibe `hmac_timestamp_out_of_range`, el cliente debe hacer retry-with-resync: consultar inmediatamente `GET /api/auth/time`, recalcular el offset y reintentar la peticion una sola vez. Si vuelve a fallar, marca el request como `FAILED`.
- Para calcular `serverOffset`, el cliente debe tomar al menos 3 muestras de `GET /api/auth/time`, medir `RTT = localReceive - localSend`, estimar `offset = serverTime + RTT/2 - localReceive`, descartar muestras cuya desviacion estandar de RTT supere 50ms y promediar las mejores muestras.

Registro Redis:

```json
{
  "sessionId": "ice-session-id",
  "playerUuid": "00000000-0000-4000-8000-000000000000",
  "clientBrand": "ICE-1.21",
  "instanceId": "random-instance-id",
  "sessionSecret": "<random-32-bytes-base64url>",
  "issuedAt": 1710000000,
  "expiresAt": 1710003600,
  "revoked": false
}
```

Esquema Redis de identidad:

- `ice_session:{session_id}`: hash con `sessionId`, `playerUuid`, `clientBrand`, `instanceId`, `sessionSecret`, `issuedAt`, `expiresAt`, `revoked`.
- `revoked_session:{session_id}`: key de bloqueo con TTL para revocacion activa.
- `revoked_player:{player_uuid}`: key opcional para bloqueo por jugador.
- `ice_nonce:{session_id}:{nonce}`: nonce usado por sesion, `SET NX`, TTL mayor a la ventana HMAC.
- `hmac_fail:{session_id}`: contador temporal de fallos fuertes de firma.

Fallos fuertes que incrementan `hmac_fail:{session_id}`:

- `invalid_hmac_signature`
- `hmac_nonce_replay`
- `client_brand_mismatch`

`hmac_timestamp_out_of_range` no revoca inmediatamente; activa retry-with-resync. Si el contador fuerte excede `ICE_HMAC_FAILURE_LIMIT`, el backend llama `revokeIceSession(session_id, "hmac_signature_abuse")`.

TTL deslizante y condicion de carrera:

- Cada fallo fuerte ejecuta un script Lua atomico en Redis.
- El script hace `INCR hmac_fail:{session_id}` y `EXPIRE hmac_fail:{session_id}` en la misma operacion atomica.
- Esto evita carreras durante rafagas `/bulk`, porque Redis serializa la ejecucion del script.
- El TTL se renueva en cada fallo; si no hay fallos durante `ICE_HMAC_FAILURE_WINDOW_SECONDS`, el contador expira y el usuario no queda castigado por errores antiguos.

La identidad real de la sesion siempre se resuelve desde Redis/PostgreSQL. El cliente no puede autodeclarar que firma como otro UUID.

Revocacion activa:

- El backend valida `revoked_session:{session_id}` antes de aceptar HMAC.
- Si `/bulk` excede limites por sesion o jugador, se llama `revokeIceSession(session_id, "bulk_rate_abuse")`.
- Si `/bulk` envia un `X-ICE-Instance-Id` distinto al de Redis, se llama `revokeIceSessionWithNonceInvalidation(session_id, "instance_id_mismatch")`.
- Desde ese momento, una firma HMAC matematicamente correcta sigue siendo rechazada con `ice_session_revoked`.
- El cliente debe reautenticarse para obtener una nueva sesion; reincidencias pueden elevarse a bloqueo por cuenta/IP en WAF.

## 7. Authlib-Injector e ICE_SESSION_KEY

La entrega de `ICE_SESSION_KEY` no debe pasar por archivos locales del launcher.

Flujo:

1. Launcher inicia autenticacion ICE.
2. Backend valida credenciales/authlib-injector.
3. Backend crea `ice_session:{session_id}` en Redis.
4. Durante el arranque de la JVM, el cliente abre handshake TLS con el auth server interno.
5. El backend entrega `session_id` y `ICE_SESSION_KEY` en memoria.
6. La key nunca se escribe en disco.
7. La key expira y puede rotarse/revocarse.

Respuesta de autenticacion para cliente/launcher:

```json
{
  "token": "<jwt>",
  "tokenType": "Bearer",
  "playerUuid": "00000000-0000-4000-8000-000000000000",
  "username": "PlayerName",
  "iceBootstrap": {
    "bootstrapToken": "<one-time-token>",
    "launcherSessionId": "<launcher-session-id>",
    "clientBrand": "ICE-1.8.9-LEGACY",
    "expiresAt": 1710000030
  }
}
```

Para sesiones `ICE-WEB`, `iceBootstrap` puede ser `null`; la web no necesita firmar `/bulk` como cliente Minecraft.

Canje de bootstrap:

```http
POST /api/auth/bootstrap HTTP/1.1
Content-Type: application/json

{
  "bootstrapToken": "<one-time-token>",
  "launcherSessionId": "<launcher-session-id>",
  "clientBrand": "ICE-1.8.9-LEGACY"
}
```

El backend usa `GETDEL ice_bootstrap:{bootstrapToken}` para garantizar uso unico. Si `clientBrand` o `launcherSessionId` no coinciden con lo emitido durante login, responde `invalid_bootstrap_token`. Cada canje exitoso genera una sesion de juego nueva con `instanceId`, `sessionId` y `sessionSecret` unicos mediante CSPRNG (`crypto.randomBytes`). Esto permite multi-boxing sin colisiones de nonce.

IP-binding del bootstrap:

- `createBootstrapToken` registra la IP de origen observada durante login.
- `/api/auth/bootstrap` exige que la IP de canje coincida con la IP registrada.
- En produccion detras de proxy/CDN, `TRUST_PROXY` debe configurarse solo para proxies confiables; si no, `req.ip` no representa al cliente real.
- El canje usa un script Lua atomico: `GET`, validar `clientBrand`, `launcherSessionId` e IP, y solo entonces `DEL`.
- Si la IP no coincide, el token no se consume y se registra `bootstrap_fail:{ip}` durante 24h para alimentar WAF/rate-limit.
- En produccion, esto debe complementarse con TLS valido y certificate/public-key pinning en el launcher/JVM.

Respuesta del canje:

```json
{
  "iceSession": {
    "sessionId": "<session-id>",
    "instanceId": "<instance-id>",
    "sessionSecret": "<random-32-bytes-base64url>",
    "playerUuid": "00000000-0000-4000-8000-000000000000",
    "clientBrand": "ICE-1.8.9-LEGACY",
    "expiresAt": 1710003600
  }
}
```

Defensa contra enumeracion de cuentas:

- Login fallido siempre responde `invalid_credentials`.
- No se distingue publicamente entre usuario inexistente, password incorrecto o cuenta no disponible.
- El status debe ser `401` para todos esos casos.
- Los logs internos pueden registrar la razon exacta, pero la respuesta publica no.
- `authService` ejecuta bcrypt contra un dummy hash con el mismo `BCRYPT_ROUNDS` cuando el usuario no existe.
- `LOGIN_MIN_RESPONSE_MS` aplica un piso sintetico de respuesta para reducir diferencias de latencia entre lookup inexistente, password incorrecta y exito.

TLS legacy:

- Objetivo moderno: TLS 1.3.
- Para 1.8.8, verificar version real de Java embebida por el launcher.
- Si Java legacy no soporta TLS 1.3, permitir TLS 1.2 solo con cipher suites fuertes.
- Deshabilitar TLS 1.0/1.1.
- El launcher debe empacar o exigir runtime Java compatible para evitar suites obsoletas.

## 8. ICE Hello Dual-Stack

Formato binario unico:

| Offset | Tamano | Campo | Tipo | Valor |
| --- | ---: | --- | --- | --- |
| `0` | 4 bytes | `magic` | `uint32` | `0x49434531` (`ICE1`) |
| `4` | 1 byte | `protocol_version` | `uint8` | `1` |
| `5` | 16 bytes | `player_uuid` | UUID raw | MSB + LSB |

Tamano total: 21 bytes.

Reglas de recepcion:

- Si el payload tiene menos de 4 bytes, se ignora sin leer `magic`.
- Leer `magic` debe ser la primera operacion logica despues de confirmar que existen al menos 4 bytes.
- Si `magic` no coincide, se ignora sin procesar el resto del payload.
- Si `magic` coincide pero el payload tiene menos o mas de 21 bytes, se rechaza completo.
- No se permite byte padding ni leer "los primeros 21 bytes" ignorando basura extra.
- Si `protocol_version` no coincide, se ignora sin log ruidoso.
- Antes de encolar un UUID para `/bulk`, el cliente debe verificar que `player_uuid` corresponde a una entidad viva cargada en el mundo local (`clientWorld.getPlayerByUuid()` o equivalente por version).
- Si no existe entidad viva, se ignora el `ICE Hello` y no se consume cuota de `/bulk`.

Abstraccion Java:

```java
public interface IcePresenceTransport {
    void sendHello(UUID playerUuid);
    void setListener(IceHelloListener listener);
}

public interface IceHelloListener {
    void onHello(UUID remotePlayerUuid);
}
```

Implementaciones:

- `Legacy188PresenceTransport`: usa `C17PacketCustomPayload` y `PacketBuffer`.
- `Modern121PresenceTransport`: usa `CustomPacketPayload` y `StreamCodec`.
- `IceHelloCodec`: modulo compartido que escribe/lee los mismos 21 bytes.

El desarrollador de cosmeticos solo llama `IcePresenceTransport.sendHello(uuid)` y escucha `onHello(uuid)`. No escribe codigo distinto por version.

## 9. Cache Java del Cliente

Limites:

- 1.8.8: maximo 512 entradas.
- 1.21: maximo 1024 entradas.
- `PENDING`: TTL 10s.
- `FAILED`: TTL 30s.
- `RESOLVED`: TTL 5min.

Reglas:

- No iterar la cache completa cada tick.
- Usar cache bounded concurrente o `ConcurrentHashMap` con mantenimiento en hilo secundario.
- Limpiar todo al desconectar, cambiar servidor o descargar mundo.
- El main thread solo consulta entradas puntuales por UUID.
- No guardar referencias fuertes a entidades, mundo o render managers desde hilos de assets.

## 10. Pipeline Asincrono de Texturas

Limites duros:

- Maximo 2 MB por archivo.
- Maximo 1024x1024 px.
- Validar SHA256 antes de decodificar.
- Rechazar URLs fuera del CDN permitido.

Flujo:

1. `/bulk` devuelve metadata y hash, no bytes de imagen.
2. Cliente encola descargas por prioridad de visibilidad/cercania.
3. Hilo I/O descarga con limite de concurrencia.
4. Validar tamano y SHA256.
5. Decodificar en worker.
6. Subir a GPU en hilo correcto con presupuesto por frame.
7. Si falla cualquier paso, render Vanilla.

## 11. Formato Unificado de Assets

Para evitar que el preview web venda algo distinto al resultado in-game, el asset fuente debe ser un formato unificado estilo Blockbench JSON:

```json
{
  "schema": "ice.cosmetic.v1",
  "assetKey": "hat.ice_crown",
  "type": "HAT",
  "displayName": "Ice Crown",
  "model": {
    "format": "blockbench-json",
    "url": "https://cdn.ice.example/models/hat/ice_crown.v1.json",
    "sha256": "..."
  },
  "texture": {
    "url": "https://cdn.ice.example/textures/hat/ice_crown.v1.png",
    "sha256": "...",
    "width": 512,
    "height": 512,
    "sizeBytes": 180000
  },
  "runtimeProfiles": {
    "web": { "lod": "preview" },
    "fabric_1_21": { "lod": "runtime" },
    "legacy_1_8_8": { "lod": "runtime_legacy" }
  }
}
```

Se permiten perfiles de runtime por diferencias tecnicas, pero deben derivar del mismo asset fuente y mantener paridad visual. Si una variante legacy cambia demasiado el resultado, el asset no se aprueba para venta multiversion.

## 12. Web Next.js y Preview Progresivo

La tienda carga primero datos ligeros:

- nombre
- precio
- categoria
- thumbnail
- ownership/equipped state

El visor 3D se carga bajo demanda con `next/dynamic`:

```tsx
const CosmeticPreview3D = dynamic(() => import("./CosmeticPreview3D"), {
  ssr: false,
  loading: () => <PreviewSkeleton />
});
```

Reglas:

- No incluir Three.js en el bundle inicial de la tienda.
- Cargar el preview cuando el usuario abre detalle o interactua con un item.
- Fallback 2D si WebGL falla o el dispositivo es low-end.
- Fallback 2D obligatorio si el dispositivo reporta memoria critica o si el asset declara textura pesada (`>= 1024px` o archivo grande).
- La compra no depende del visor 3D.

Identidad visual:

- Paneles: `background: rgba(0, 5, 15, 0.59)`.
- Blur: `backdrop-filter: blur(12px)`.
- Borde: `1px solid rgba(0, 200, 255, 0.2)`.
- Cyan `#00C8FF` solo para CTA, focus, active state y estado `Sincronizando con ICE Account`.

## 13. Estado Visual de Compra

Despues de iniciar checkout Stripe:

- `PENDING_PAYMENT`: esperando confirmacion provider.
- `SYNCING_ICE_ACCOUNT`: webhook recibido/procesando PostgreSQL.
- `READY`: ownership confirmado y Redis invalidado.
- `FAILED`: pago fallido o webhook no verificable.

Texto UI recomendado: `Sincronizando con ICE Account`.

## 14. Inspiracion Lunar/Feather sin Deuda Tecnica

Referencias observadas:

- Lunar comunica claramente descarga, store, features, mods, boost de FPS y soporte multi-OS.
- Feather destaca FPS boost, mods propios, voice chat, HUD/customizacion, mod manager y flexibilidad.

Lo que ICE debe tomar:

- Jerarquia comercial clara: Download, Store, Features, Performance, Support.
- Galeria de cosmeticos con preview fuerte antes de compra.
- Secciones de rendimiento con metricas visibles.
- Layout modular para categorias de cosméticos y configuracion.
- Mensajes concretos sobre FPS/latency, no copy generico.

Lo que ICE no debe tomar:

- Dependencia oficial de Optifine.
- Paletas genericas o demasiado saturadas.
- Bundles pesados que bloqueen la primera carga.
- Promesas visuales que no sean identicas al resultado in-game.

## 15. Criterios de Aprobacion Antes de Java/Fabric

- `POST /api/v1/equipment/bulk` documentado e implementado.
- Redis session binding y HMAC request signing implementados.
- Cache-hit ratio mayor a 90% bajo 500 RPS.
- Webhook Stripe idempotente y transaccional.
- Invalidacion Redis post-commit con retry.
- Contrato de assets con SHA256, tamano y dimensiones.
- Abstraccion Java `IcePresenceTransport` aprobada.
- Politica Optifine: no soportado oficialmente; modo conservador si aparece.
