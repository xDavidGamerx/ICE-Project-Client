const env = require("../config/env");
const iceSessionService = require("../services/iceSessionService");
const hmacSignatureService = require("../services/hmacSignatureService");

function reject(statusCode, message, details) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (details) {
    error.details = details;
  }
  return error;
}

async function rejectAndRecordFailure(sessionId, reason, next) {
  if (sessionId) {
    const result = await iceSessionService.recordHmacFailure(sessionId, reason);

    if (result.revoked) {
      return next(reject(403, "ice_session_revoked"));
    }
  }

  return next(reject(401, reason));
}

async function validateHmacSignature(req, _res, next) {
  const sessionId = req.header("x-ice-session-id");
  const timestamp = req.header("x-ice-timestamp");
  const nonce = req.header("x-ice-nonce");
  const signature = req.header("x-ice-signature");
  const clientBrand = req.header("x-ice-client-brand");
  const instanceId = req.header("x-ice-instance-id");
  const serverTime = Math.floor(Date.now() / 1000);

  if (
    !sessionId ||
    !timestamp ||
    !nonce ||
    !signature ||
    !clientBrand ||
    !instanceId
  ) {
    return next(reject(401, "missing_hmac_headers"));
  }

  const parsedTimestamp = Number(timestamp);

  if (!Number.isInteger(parsedTimestamp)) {
    return next(reject(401, "invalid_hmac_timestamp"));
  }

  const skew = Math.abs(serverTime - parsedTimestamp);

  if (skew > env.iceHmacMaxSkewSeconds) {
    return next(
      reject(401, "hmac_timestamp_out_of_range", {
        serverTime,
        maxSkewSeconds: env.iceHmacMaxSkewSeconds
      })
    );
  }

  try {
    const session = await iceSessionService.getIceSession(sessionId);

    if (!session) {
      return next(reject(401, "ice_session_not_found"));
    }

    if (session.revoked) {
      return next(reject(403, "ice_session_revoked"));
    }

    if (session.expiresAt <= serverTime) {
      return next(reject(401, "ice_session_expired"));
    }

    if (session.clientBrand !== clientBrand) {
      return rejectAndRecordFailure(sessionId, "client_brand_mismatch", next);
    }

    if (session.instanceId !== instanceId) {
      await iceSessionService.revokeIceSessionWithNonceInvalidation(
        sessionId,
        "instance_id_mismatch"
      );
      return next(reject(403, "ice_session_revoked"));
    }

    const nonceAccepted = await iceSessionService.markNonceUsed(sessionId, nonce);

    if (!nonceAccepted) {
      return rejectAndRecordFailure(sessionId, "hmac_nonce_replay", next);
    }

    const bodyHash = hmacSignatureService.sha256Hex(req.rawBody || "");
    const canonicalPath = `${req.baseUrl}${req.path}`;
    const canonicalString = hmacSignatureService.buildCanonicalString({
      method: req.method,
      path: canonicalPath,
      bodyHash,
      timestamp,
      nonce,
      clientBrand,
      instanceId
    });
    const expectedSignature = hmacSignatureService.signCanonicalString(
      canonicalString,
      session.sessionSecret
    );

    if (!hmacSignatureService.signaturesMatch(expectedSignature, signature)) {
      return rejectAndRecordFailure(sessionId, "invalid_hmac_signature", next);
    }

    req.iceSession = {
      sessionId,
      playerUuid: session.playerUuid,
      clientBrand: session.clientBrand,
      instanceId: session.instanceId
    };

    return next();
  } catch (error) {
    if (error && error.message && error.message.includes("ECONNREFUSED")) {
      return next(reject(503, "redis_unavailable"));
    }

    return next(error);
  }
}

module.exports = validateHmacSignature;
