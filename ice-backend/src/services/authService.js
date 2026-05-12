const bcrypt = require("bcrypt");
const { randomUUID } = require("crypto");
const pool = require("../db/pool");
const env = require("../config/env");
const iceSessionService = require("./iceSessionService");
const jwtService = require("./jwtService");

const dummyPasswordHash = bcrypt.hashSync(
  "ice-invalid-password-dummy",
  env.bcryptRounds
);

function normalizeClientBrand(clientBrand) {
  return typeof clientBrand === "string" ? clientBrand.trim().toUpperCase() : "";
}

function assertAllowedClientBrand(clientBrand) {
  if (!env.allowedClientBrands.includes(clientBrand)) {
    const error = new Error("unsupported_client_brand");
    error.statusCode = 400;
    throw error;
  }
}

function assertValidCredentials(username, password) {
  if (typeof username !== "string" || !/^[A-Za-z0-9_]{3,16}$/.test(username)) {
    const error = new Error("invalid_username");
    error.statusCode = 400;
    throw error;
  }

  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    const error = new Error("invalid_password");
    error.statusCode = 400;
    throw error;
  }
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForLoginFloor(startedAt) {
  const elapsed = Date.now() - startedAt;
  const remaining = env.loginMinResponseMs - elapsed;

  if (remaining > 0) {
    await wait(remaining);
  }
}

async function buildAuthSession(player, clientBrand, requestIp) {
  const session = {
    playerUuid: player.player_uuid,
    username: player.username,
    token: jwtService.issuePlayerToken(player, clientBrand)
  };

  if (clientBrand !== "ICE-WEB") {
    session.iceBootstrap = await iceSessionService.createBootstrapToken({
      playerUuid: player.player_uuid,
      clientBrand,
      launcherSessionId: randomUUID(),
      requestIp
    });
  }

  return session;
}

async function registerPlayer({ username, password, clientBrand = "ICE-WEB" }, requestIp) {
  const normalizedBrand = normalizeClientBrand(clientBrand);
  assertAllowedClientBrand(normalizedBrand);
  assertValidCredentials(username, password);

  const playerUuid = randomUUID();
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `
        INSERT INTO players (username, uuid_type, player_uuid, password_hash)
        VALUES ($1, 'ICE', $2, $3)
        RETURNING id, username, player_uuid
      `,
      [username, playerUuid, passwordHash]
    );

    await client.query(
      `
        INSERT INTO player_cosmetics (player_id)
        VALUES ($1)
        ON CONFLICT (player_id) DO NOTHING
      `,
      [result.rows[0].id]
    );

    await client.query("COMMIT");

    const player = result.rows[0];

    return buildAuthSession(player, normalizedBrand, requestIp);
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      const conflict = new Error("username_already_exists");
      conflict.statusCode = 409;
      throw conflict;
    }

    throw error;
  } finally {
    client.release();
  }
}

async function loginPlayer({ username, password, clientBrand }, requestIp) {
  const startedAt = Date.now();
  const normalizedBrand = normalizeClientBrand(clientBrand);
  try {
    assertAllowedClientBrand(normalizedBrand);

    if (typeof username !== "string" || typeof password !== "string") {
      const error = new Error("invalid_credentials");
      error.statusCode = 401;
      throw error;
    }

    let player = null;
    let passwordMatches = false;

    const result = await pool.query(
      `
        SELECT id, username, player_uuid, password_hash
        FROM players
        WHERE username = $1
        LIMIT 1
      `,
      [username]
    );

    if (result.rowCount === 1) {
      player = result.rows[0];
    }

    const hashToCompare = player ? player.password_hash : dummyPasswordHash;
    passwordMatches = await bcrypt.compare(password, hashToCompare);

    if (!player || !passwordMatches) {
      const error = new Error("invalid_credentials");
      error.statusCode = 401;
      throw error;
    }

    return await buildAuthSession(player, normalizedBrand, requestIp);
  } finally {
    await waitForLoginFloor(startedAt);
  }
}

module.exports = {
  exchangeBootstrapToken: iceSessionService.exchangeBootstrapToken,
  loginPlayer,
  recordBootstrapFailure: iceSessionService.recordBootstrapFailure,
  registerPlayer
};
