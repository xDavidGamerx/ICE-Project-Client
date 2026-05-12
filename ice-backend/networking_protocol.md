# ICE Networking Protocol

## Fuente de Verdad

La API de `ice-backend` es la unica fuente de verdad para identidad, compras y equipamiento del ICE Client. El launcher y el cliente Minecraft no deben guardar compras ni cosmeticos equipados como estado local persistente.

## Endpoint de Equipamiento

Los clientes ICE 1.8.8 y ICE 1.21 deben consultar el equipamiento real con:

```http
GET /api/v1/player/{uuid}/equipment HTTP/1.1
Host: api.ice.example
Authorization: Bearer <jwt_emitido_por_nextjs>
X-ICE-Client-Brand: ICE-1.8.8
Accept: application/json
```

Para 1.21:

```http
X-ICE-Client-Brand: ICE-1.21
```

Respuesta exitosa:

```json
{
  "playerUuid": "00000000-0000-4000-8000-000000000000",
  "equipment": {
    "hatId": null,
    "wingId": 12,
    "capeId": 4
  }
}
```

Los valores `null` significan que el slot esta vacio. No se deben reemplazar por `0` ni por IDs magicos.

## JWT Obligatorio

Ningun request puede leer cosmeticos sin un JWT valido emitido por la web Next.js. El token debe usar:

- `iss`: `ice-web`
- `aud`: `ice-api`
- `sub`: UUID del usuario autenticado o identificador interno de sesion
- `client_brand`: `ICE-1.8.8` o `ICE-1.21`
- `exp`: expiracion corta

El backend verifica firma, issuer, audience y expiracion con `JWT_SECRET`.

### Sincronizacion de Hora para HMAC

El cliente debe consultar `GET /api/auth/time` al iniciar sesion y guardar un offset en memoria:

```text
serverOffset = serverTime - localEpochSeconds
adjustedTimestamp = localEpochSeconds + serverOffset
```

El cliente debe tomar al menos 3 muestras y compensar latencia:

```text
localSend = now()
serverTime = response.serverTime
localReceive = now()
RTT = localReceive - localSend
sampleOffset = serverTime + RTT / 2 - localReceive
```

Debe promediar las mejores muestras y descartar muestras cuya desviacion estandar de RTT supere 50ms antes de fijar `serverOffset`.

Si una peticion firmada recibe `hmac_timestamp_out_of_range`, el cliente debe hacer retry-with-resync:

1. Consultar inmediatamente `GET /api/auth/time`.
2. Recalcular `serverOffset`.
3. Reintentar la peticion una unica vez.
4. Si vuelve a fallar, marcar el estado como `FAILED`.

No se debe ampliar la ventana HMAC para compensar relojes locales rotos, porque debilita la defensa anti-replay.

### Request Signing de `/bulk`

El endpoint publico `POST /api/v1/equipment/bulk` no acepta JWT de usuario para leer cosmeticos de terceros. Acepta una sesion ICE efimera creada por bootstrap y requiere HMAC:

```http
X-ICE-Client-Brand: ICE-1.21
X-ICE-Session-Id: <session-id>
X-ICE-Instance-Id: <instance-id>
X-ICE-Timestamp: <adjusted-epoch-seconds>
X-ICE-Nonce: <random-nonce>
X-ICE-Signature: <hmac-sha256-hex>
```

Canonical string:

```text
METHOD + "\n" +
PATH + "\n" +
SHA256(body) + "\n" +
timestamp + "\n" +
nonce + "\n" +
client_brand + "\n" +
instance_id
```

El `instance_id` se genera en el backend durante el canje del bootstrap token. Si el header `X-ICE-Instance-Id` no coincide con el valor almacenado en Redis para `ice_session:{session_id}`, el backend revoca la sesion y elimina los nonces `ice_nonce:{session_id}:*`. El cliente debe tratarlo como sesion comprometida y reautenticarse, no como error de red.

### Endpoints de Autenticacion

Registro web:

```http
POST /api/auth/register HTTP/1.1
Content-Type: application/json

{
  "username": "PlayerName",
  "password": "password-seguro",
  "clientBrand": "ICE-WEB"
}
```

El backend genera automaticamente un `player_uuid` version 4, guarda `password_hash` con bcrypt y crea la fila inicial en `player_cosmetics`.

Login web/launcher:

```http
POST /api/auth/login HTTP/1.1
Content-Type: application/json

{
  "username": "PlayerName",
  "password": "password-seguro",
  "clientBrand": "ICE-1.21"
}
```

Respuesta:

```json
{
  "token": "<jwt>",
  "tokenType": "Bearer",
  "iceBootstrap": {
    "bootstrapToken": "<one-time-token>",
    "launcherSessionId": "<launcher-session-id>",
    "clientBrand": "ICE-1.21",
    "expiresAt": 1710000030
  },
  "playerUuid": "00000000-0000-4000-8000-000000000000",
  "username": "PlayerName"
}
```

El `sub` del JWT siempre es `player_uuid`. El claim `client_brand` debe ser dinamico: `ICE-WEB` para sesiones de web, `ICE-1.8.8` para launcher/cliente legacy y `ICE-1.21` para launcher/cliente moderno.

Para `ICE-WEB`, `iceBootstrap` puede ser `null`. El login fallido siempre debe responder `invalid_credentials` con status `401`, sin distinguir si el usuario existe, para evitar enumeracion de cuentas.

La JVM canjea el bootstrap token de un solo uso:

```http
POST /api/auth/bootstrap HTTP/1.1
Content-Type: application/json

{
  "bootstrapToken": "<one-time-token>",
  "launcherSessionId": "<launcher-session-id>",
  "clientBrand": "ICE-1.21"
}
```

El backend valida con `GETDEL`, exige que `clientBrand` y `launcherSessionId` coincidan, y genera una sesion de juego unica por instancia:

```json
{
  "iceSession": {
    "sessionId": "<session-id>",
    "instanceId": "<instance-id>",
    "sessionSecret": "<random-32-bytes-base64url>",
    "playerUuid": "00000000-0000-4000-8000-000000000000",
    "clientBrand": "ICE-1.21",
    "expiresAt": 1710003600
  }
}
```

El bootstrap queda ligado a la IP observada durante login. El backend solo consume el token si IP, `clientBrand` y `launcherSessionId` coinciden; intentos fallidos se registran como `bootstrap_fail:{ip}`.

## Validacion de Client Brand

El `Client Brand` no debe confiarse solo desde un header, porque un atacante podria copiarlo. El flujo requerido es:

1. El cliente inicia sesion mediante la web/launcher autorizado.
2. Next.js emite un JWT firmado con el claim `client_brand`.
3. El cliente envia `X-ICE-Client-Brand` en cada request.
4. La API compara `X-ICE-Client-Brand` contra el claim firmado `client_brand`.
5. La API rechaza marcas no incluidas en `ALLOWED_CLIENT_BRANDS`.

Esto evita spoofing trivial: aunque alguien cambie el header, no puede cambiar el `client_brand` firmado sin conocer el secreto o la llave de firma.

## Peer-to-Peer Discovery Dual-Stack

La deteccion de otros usuarios ICE dentro de servidores Minecraft debe ser dual-stack: compatible entre clientes 1.8.8 y 1.21. La version del juego cambia la API de networking, pero no cambia el contrato de bytes.

Reglas obligatorias:

- Canal logico: `ice:presence`.
- Mensaje: `ICE Hello`.
- Formato binario identico en 1.8.8 y 1.21.
- Cooldown minimo de envio: 10 segundos por jugador/servidor.
- El paquete se usa solo como presencia local; compras y equipamiento siguen viniendo de la API central.

### Formato Binario `ICE Hello`

Todos los enteros se escriben en big-endian/network order. El payload debe ser pequeno y estable:

| Offset | Tamano | Campo | Tipo | Valor |
| --- | ---: | --- | --- | --- |
| `0` | 4 bytes | `magic` | `uint32` | `0x49434531` (`ICE1`) |
| `4` | 1 byte | `protocol_version` | `uint8` | `1` |
| `5` | 16 bytes | `player_uuid` | UUID raw | UUID del jugador, MSB seguido de LSB |

Tamano total: 21 bytes.

El `magic` evita falsos positivos de otros mods/plugins que usen payloads parecidos. Si `magic` no coincide, el cliente debe ignorar el mensaje sin log ruidoso. Si `protocol_version` no es compatible, el cliente debe ignorarlo y mantener la sesion normal.

Reglas anti-spoofing y anti-padding:

- Si el payload tiene menos de 4 bytes, se ignora sin leer `magic`.
- La primera operacion logica debe ser leer `magic` despues de confirmar que existen al menos 4 bytes.
- Si `magic` no coincide con `0x49434531`, se ignora sin procesar el resto.
- Si `magic` coincide, el payload recibido debe medir exactamente 21 bytes.
- Si mide menos o mas de 21 bytes, el cliente debe rechazarlo completo.
- No se permite byte padding ni datos extra al final del buffer.
- Antes de encolar el UUID para `/api/v1/equipment/bulk`, el cliente debe verificar que el UUID corresponde a una entidad de jugador viva y cargada en el mundo local.
- Si `clientWorld.getPlayerByUuid(uuid)` o su equivalente por version no encuentra entidad viva, se ignora el paquete y no se consulta la API.

### 1.8.8 Legacy Logic

El cliente 1.8.8 debe enviar la presencia con `C17PacketCustomPayload`:

```text
channel: ice:presence
payload: ICE Hello de 21 bytes
```

Implementacion esperada:

- Construir un buffer pequeno con `magic`, `protocol_version` y UUID raw.
- Usar `C17PacketCustomPayload` para publicar el buffer en `ice:presence`.
- Al recibir un custom payload del mismo canal, leer exactamente el mismo formato `ICE Hello`.
- Rechazar el paquete si `PacketBuffer.readableBytes()` no es exactamente `21`.
- Verificar entidad viva antes de encolar el UUID para `/bulk`.
- No enviar mas de un paquete de presencia cada 10 segundos.

Nota legacy/Optifine: el decoder debe ejecutarse fuera de cualquier logica de render. El handler de red copia exactamente 21 bytes a un buffer propio, valida `magic`, longitud y version, y solo publica el UUID validado hacia la cola de presencia. El render thread nunca lee directamente desde `PacketBuffer`, evitando corrupcion por inyecciones de canales o hooks de Optifine durante render.

### 1.21 Modern Fabric

El cliente 1.21 debe enviar la presencia con `CustomPacketPayload` y `StreamCodec`:

```text
id: ice:presence
codec: StreamCodec que escribe/lee ICE Hello de 21 bytes
```

Implementacion esperada:

- Definir un `CustomPacketPayload` para `ice:presence`.
- Implementar un `StreamCodec` que serialice los mismos 21 bytes.
- Al recibir el payload, validar `magic`, `protocol_version` y leer UUID raw.
- Rechazar payloads con tamano distinto de 21 bytes.
- Verificar entidad viva antes de encolar el UUID para `/bulk`.
- No enviar mas de un paquete de presencia cada 10 segundos.

### Interoperabilidad

La interoperabilidad depende de que ambas versiones escriban bytes identicos. No se permite agregar strings, JSON, longitudes dinamicas, nombres de usuario, cosmetic IDs ni flags fuera del contrato `ICE Hello v1`.

Un cliente 1.8.8 que envia:

```text
49 43 45 31 01 <16 bytes uuid>
```

debe ser leido por 1.21 como:

```text
magic = 0x49434531
protocol_version = 1
player_uuid = <mismos 16 bytes uuid>
```

Y el caso inverso debe producir exactamente el mismo resultado.

### Cooldown Anti-Spam

El envio automatico de presencia debe respetar un cooldown minimo de 10 segundos. Esto reduce riesgo de expulsiones por packet spam en servidores competitivos como Hypixel o similares.

Reglas de cooldown:

- Enviar presencia al entrar al servidor si no hubo envio en los ultimos 10 segundos.
- Reenviar como maximo una vez cada 10 segundos mientras el jugador siga conectado.
- Reiniciar el temporizador al cambiar de servidor.
- No enviar bursts al cambiar de dimension, abrir menus, cambiar cosmeticos o recibir paquetes de otros usuarios.

### Cuadro Comparativo

| Aspecto | 1.8.8 Legacy | 1.21 Modern Fabric | Compatibilidad |
| --- | --- | --- | --- |
| API de envio | `C17PacketCustomPayload` | `CustomPacketPayload` | Diferente API, mismo payload |
| Canal/ID | `ice:presence` | `ice:presence` | Debe ser identico |
| Codec | Buffer manual | `StreamCodec` | Debe escribir los mismos bytes |
| `magic` | `uint32 0x49434531` | `uint32 0x49434531` | Identico |
| Version | `uint8 1` | `uint8 1` | Identico |
| UUID | 16 bytes raw, MSB + LSB | 16 bytes raw, MSB + LSB | Identico |
| Tamano total | 21 bytes | 21 bytes | Identico |
| Frecuencia | Maximo 1 envio / 10s | Maximo 1 envio / 10s | Identico |
| Datos prohibidos | JSON, username, cosmeticos, compras | JSON, username, cosmeticos, compras | Nunca van en presencia |

## Codigos de Error

- `401 missing_bearer_token`: falta `Authorization: Bearer`.
- `401 invalid_or_expired_token`: token invalido o expirado.
- `403 missing_client_brand`: falta header o claim `client_brand`.
- `403 client_brand_mismatch`: el header no coincide con el claim firmado.
- `403 unsupported_client_brand`: la marca no esta permitida.
- `400 invalid_uuid`: UUID invalido.
- `404 player_not_found`: el jugador no existe en PostgreSQL.
