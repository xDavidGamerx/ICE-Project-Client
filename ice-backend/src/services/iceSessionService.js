const { randomBytes } = require("crypto");
const { getRedis } = require("../db/redisClient");
const env = require("../config/env");

function sessionKey(sessionId) {
  return `ice_session:${sessionId}`;
}

function revokedSessionKey(sessionId) {
  return `revoked_session:${sessionId}`;
}

function revokedPlayerKey(playerUuid) {
  return `revoked_player:${playerUuid}`;
}

function bootstrapKey(bootstrapToken) {
  return `ice_bootstrap:${bootstrapToken}`;
}

async function createIceSession({ playerUuid, clientBrand, launcherSessionId }) {
  const redis = await getRedis();
  const sessionId = randomBytes(16).toString("hex");
  const instanceId = randomBytes(16).toString("hex");
  const sessionSecret = randomBytes(32).toString("base64url");
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + env.iceSessionTtlSeconds;

  const session = {
    sessionId,
    playerUuid,
    clientBrand,
    launcherSessionId: launcherSessionId || "",
    instanceId,
    sessionSecret,
    issuedAt: String(issuedAt),
    expiresAt: String(expiresAt),
    revoked: "false"
  };

  await redis.hSet(sessionKey(sessionId), session);
  await redis.expire(sessionKey(sessionId), env.iceSessionTtlSeconds);

  return {
    sessionId,
    instanceId,
    sessionSecret,
    playerUuid,
    clientBrand,
    expiresAt
  };
}

async function createBootstrapToken({
  playerUuid,
  clientBrand,
  launcherSessionId,
  requestIp
}) {
  const redis = await getRedis();
  const bootstrapToken = randomBytes(32).toString("base64url");
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + env.iceBootstrapTtlSeconds;

  const payload = {
    playerUuid,
    clientBrand,
    launcherSessionId,
    requestIp,
    issuedAt,
    expiresAt
  };

  await redis.set(bootstrapKey(bootstrapToken), JSON.stringify(payload), {
    EX: env.iceBootstrapTtlSeconds,
    NX: true
  });

  return {
    bootstrapToken,
    launcherSessionId,
    clientBrand,
    expiresAt
  };
}

async function exchangeBootstrapToken({
  bootstrapToken,
  clientBrand,
  launcherSessionId,
  requestIp
}) {
  const redis = await getRedis();
  const raw = await redis.eval(
    `
      local raw = redis.call('GET', KEYS[1])
      if not raw then
        return nil
      end

      local ok, payload = pcall(cjson.decode, raw)
      if not ok then
        redis.call('DEL', KEYS[1])
        return nil
      end

      if payload.clientBrand ~= ARGV[1] then
        return '__MISMATCH__'
      end

      if payload.launcherSessionId ~= ARGV[2] then
        return '__MISMATCH__'
      end

      if payload.requestIp ~= ARGV[3] then
        return '__MISMATCH__'
      end

      redis.call('DEL', KEYS[1])
      return raw
    `,
    {
      keys: [bootstrapKey(bootstrapToken)],
      arguments: [clientBrand, launcherSessionId, requestIp || ""]
    }
  );

  if (!raw || raw === "__MISMATCH__") {
    await recordBootstrapFailure(requestIp, "invalid_bootstrap_token");
    const error = new Error("invalid_bootstrap_token");
    error.statusCode = 401;
    throw error;
  }

  const payload = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);

  if (
    payload.expiresAt <= now ||
    payload.clientBrand !== clientBrand ||
    payload.launcherSessionId !== launcherSessionId
  ) {
    const error = new Error("invalid_bootstrap_token");
    error.statusCode = 401;
    throw error;
  }

  return createIceSession({
    playerUuid: payload.playerUuid,
    clientBrand: payload.clientBrand,
    launcherSessionId: payload.launcherSessionId
  });
}

async function recordBootstrapFailure(requestIp, reason) {
  const redis = await getRedis();
  const key = `bootstrap_fail:${requestIp || "unknown"}`;

  await redis.eval(
    `
      local count = redis.call('INCR', KEYS[1])
      redis.call('EXPIRE', KEYS[1], ARGV[1])
      return count
    `,
    {
      keys: [key],
      arguments: [String(env.iceBootstrapFailureTtlSeconds)]
    }
  );
}

async function getIceSession(sessionId) {
  const redis = await getRedis();

  if (await redis.exists(revokedSessionKey(sessionId))) {
    return { revoked: true };
  }

  const session = await redis.hGetAll(sessionKey(sessionId));

  if (!session || !session.sessionId) {
    return null;
  }

  if (session.revoked === "true") {
    return { ...session, revoked: true };
  }

  if (await redis.exists(revokedPlayerKey(session.playerUuid))) {
    return { ...session, revoked: true };
  }

  return {
    ...session,
    revoked: false,
    issuedAt: Number(session.issuedAt),
    expiresAt: Number(session.expiresAt)
  };
}

async function revokeIceSession(sessionId, reason = "manual_revocation") {
  const redis = await getRedis();
  const session = await redis.hGetAll(sessionKey(sessionId));
  const now = Math.floor(Date.now() / 1000);

  if (session && session.sessionId) {
    await redis.hSet(sessionKey(sessionId), {
      revoked: "true",
      revokedReason: reason,
      revokedAt: String(now),
      sessionSecret: ""
    });
  }

  await redis.set(revokedSessionKey(sessionId), reason, {
    EX: env.iceSessionTtlSeconds
  });
}

async function invalidateSessionNonces(sessionId) {
  const redis = await getRedis();
  const pattern = `ice_nonce:${sessionId}:*`;
  const keys = [];

  for await (const key of redis.scanIterator({
    MATCH: pattern,
    COUNT: 100
  })) {
    keys.push(key);
  }

  if (keys.length > 0) {
    await redis.del(keys);
  }

  return keys.length;
}

async function revokeIceSessionWithNonceInvalidation(
  sessionId,
  reason = "session_integrity_failure"
) {
  await revokeIceSession(sessionId, reason);
  const invalidatedNonces = await invalidateSessionNonces(sessionId);

  return { revoked: true, invalidatedNonces };
}

async function markNonceUsed(sessionId, nonce) {
  const redis = await getRedis();
  const key = `ice_nonce:${sessionId}:${nonce}`;
  const result = await redis.set(key, "1", {
    EX: env.iceHmacNonceTtlSeconds,
    NX: true
  });

  return result === "OK";
}

async function recordHmacFailure(sessionId, reason) {
  const redis = await getRedis();
  const key = `hmac_fail:${sessionId}`;
  const count = Number(
    await redis.eval(
      `
        local count = redis.call('INCR', KEYS[1])
        redis.call('EXPIRE', KEYS[1], ARGV[1])
        return count
      `,
      {
        keys: [key],
        arguments: [String(env.iceHmacFailureWindowSeconds)]
      }
    )
  );

  if (count >= env.iceHmacFailureLimit) {
    await revokeIceSession(sessionId, reason);
    return { revoked: true, count };
  }

  return { revoked: false, count };
}

module.exports = {
  createBootstrapToken,
  createIceSession,
  exchangeBootstrapToken,
  getIceSession,
  invalidateSessionNonces,
  markNonceUsed,
  recordBootstrapFailure,
  recordHmacFailure,
  revokeIceSession,
  revokeIceSessionWithNonceInvalidation
};
