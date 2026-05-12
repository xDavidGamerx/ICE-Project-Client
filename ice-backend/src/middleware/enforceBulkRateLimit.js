const env = require("../config/env");
const { getRedis } = require("../db/redisClient");
const iceSessionService = require("../services/iceSessionService");

async function incrementWindow(redis, key, ttlSeconds) {
  const count = await redis.incr(key);

  if (count === 1) {
    await redis.expire(key, ttlSeconds);
  }

  return count;
}

function windowSuffix() {
  return Math.floor(Date.now() / 60000);
}

function rateError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function enforceBulkRateLimit(req, _res, next) {
  try {
    const redis = await getRedis();
    const suffix = windowSuffix();
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const sessionId = req.iceSession.sessionId;
    const playerUuid = req.iceSession.playerUuid;

    const [ipCount, sessionCount, playerCount] = await Promise.all([
      incrementWindow(redis, `rate:bulk:ip:${ip}:${suffix}`, 90),
      incrementWindow(redis, `rate:bulk:session:${sessionId}:${suffix}`, 90),
      incrementWindow(redis, `rate:bulk:player:${playerUuid}:${suffix}`, 90)
    ]);

    if (ipCount > env.iceBulkIpLimitPerMinute) {
      return next(rateError(429, "bulk_ip_rate_limited"));
    }

    if (
      sessionCount > env.iceBulkSessionLimitPerMinute ||
      playerCount > env.iceBulkPlayerLimitPerMinute
    ) {
      await iceSessionService.revokeIceSession(sessionId, "bulk_rate_abuse");
      return next(rateError(403, "ice_session_revoked"));
    }

    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = enforceBulkRateLimit;
