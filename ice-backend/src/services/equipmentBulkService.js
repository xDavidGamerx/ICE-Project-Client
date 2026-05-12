const pool = require("../db/pool");
const { getRedis } = require("../db/redisClient");

const EQUIPMENT_TTL_SECONDS = 300;

const slotMap = {
  hat: "hat_id",
  wing: "wing_id",
  cape: "cape_id",
  shirt: "shirt_id",
  pants: "pants_id",
  shoes: "shoes_id"
};

function cacheKey(playerUuid) {
  return `equipment:${playerUuid}`;
}

function normalizeUuidList(uuids) {
  if (!Array.isArray(uuids)) {
    const error = new Error("invalid_uuid_list");
    error.statusCode = 400;
    throw error;
  }

  if (uuids.length > 100) {
    const error = new Error("too_many_uuids");
    error.statusCode = 413;
    throw error;
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const unique = [];
  const seen = new Set();

  for (const uuid of uuids) {
    if (typeof uuid !== "string" || !uuidPattern.test(uuid)) {
      const error = new Error("invalid_uuid");
      error.statusCode = 400;
      throw error;
    }

    const normalized = uuid.toLowerCase();

    if (!seen.has(normalized)) {
      seen.add(normalized);
      unique.push(normalized);
    }
  }

  return unique;
}

function assetFromRow(row, slot) {
  const prefix = `${slot}_`;

  if (!row[slotMap[slot]]) {
    return null;
  }

  return {
    id: row[slotMap[slot]],
    assetKey: row[`${prefix}asset_key`],
    modelUrl: row[`${prefix}model_url`],
    textureUrl: row[`${prefix}texture_url`],
    sha256: row[`${prefix}sha256`],
    sizeBytes: row[`${prefix}size_bytes`],
    width: row[`${prefix}width`],
    height: row[`${prefix}height`],
    version: row[`${prefix}asset_version`]
  };
}

function equipmentFromRow(row) {
  return {
    playerUuid: row.player_uuid,
    status: "FOUND",
    equipment: {
      hat: assetFromRow(row, "hat"),
      wing: assetFromRow(row, "wing"),
      cape: assetFromRow(row, "cape"),
      shirt: assetFromRow(row, "shirt"),
      pants: assetFromRow(row, "pants"),
      shoes: assetFromRow(row, "shoes")
    }
  };
}

async function readCachedEquipment(redis, uuids) {
  if (uuids.length === 0) {
    return { results: [], misses: [] };
  }

  const values = await redis.mGet(uuids.map(cacheKey));
  const results = [];
  const misses = [];

  values.forEach((value, index) => {
    if (value) {
      results.push(JSON.parse(value));
    } else {
      misses.push(uuids[index]);
    }
  });

  return { results, misses };
}

async function queryEquipment(misses) {
  if (misses.length === 0) {
    return [];
  }

  const result = await pool.query(
    `
      SELECT
        p.player_uuid,
        pc.hat_id,
        pc.wing_id,
        pc.cape_id,
        pc.shirt_id,
        pc.pants_id,
        pc.shoes_id,
        hat.asset_key AS hat_asset_key,
        hat.model_url AS hat_model_url,
        hat.texture_url AS hat_texture_url,
        hat.sha256 AS hat_sha256,
        hat.size_bytes AS hat_size_bytes,
        hat.width AS hat_width,
        hat.height AS hat_height,
        hat.asset_version AS hat_asset_version,
        wing.asset_key AS wing_asset_key,
        wing.model_url AS wing_model_url,
        wing.texture_url AS wing_texture_url,
        wing.sha256 AS wing_sha256,
        wing.size_bytes AS wing_size_bytes,
        wing.width AS wing_width,
        wing.height AS wing_height,
        wing.asset_version AS wing_asset_version,
        cape.asset_key AS cape_asset_key,
        cape.model_url AS cape_model_url,
        cape.texture_url AS cape_texture_url,
        cape.sha256 AS cape_sha256,
        cape.size_bytes AS cape_size_bytes,
        cape.width AS cape_width,
        cape.height AS cape_height,
        cape.asset_version AS cape_asset_version,
        shirt.asset_key AS shirt_asset_key,
        shirt.model_url AS shirt_model_url,
        shirt.texture_url AS shirt_texture_url,
        shirt.sha256 AS shirt_sha256,
        shirt.size_bytes AS shirt_size_bytes,
        shirt.width AS shirt_width,
        shirt.height AS shirt_height,
        shirt.asset_version AS shirt_asset_version,
        pants.asset_key AS pants_asset_key,
        pants.model_url AS pants_model_url,
        pants.texture_url AS pants_texture_url,
        pants.sha256 AS pants_sha256,
        pants.size_bytes AS pants_size_bytes,
        pants.width AS pants_width,
        pants.height AS pants_height,
        pants.asset_version AS pants_asset_version,
        shoes.asset_key AS shoes_asset_key,
        shoes.model_url AS shoes_model_url,
        shoes.texture_url AS shoes_texture_url,
        shoes.sha256 AS shoes_sha256,
        shoes.size_bytes AS shoes_size_bytes,
        shoes.width AS shoes_width,
        shoes.height AS shoes_height,
        shoes.asset_version AS shoes_asset_version
      FROM players p
      LEFT JOIN player_cosmetics pc ON pc.player_id = p.id
      LEFT JOIN cosmetic_assets hat ON hat.id = pc.hat_id
      LEFT JOIN cosmetic_assets wing ON wing.id = pc.wing_id
      LEFT JOIN cosmetic_assets cape ON cape.id = pc.cape_id
      LEFT JOIN cosmetic_assets shirt ON shirt.id = pc.shirt_id
      LEFT JOIN cosmetic_assets pants ON pants.id = pc.pants_id
      LEFT JOIN cosmetic_assets shoes ON shoes.id = pc.shoes_id
      WHERE p.player_uuid = ANY($1::uuid[])
    `,
    [misses]
  );

  return result.rows.map(equipmentFromRow);
}

async function writeCachedEquipment(redis, results) {
  if (results.length === 0) {
    return;
  }

  const commands = redis.multi();

  for (const equipment of results) {
    commands.set(cacheKey(equipment.playerUuid), JSON.stringify(equipment), {
      EX: EQUIPMENT_TTL_SECONDS
    });
  }

  await commands.exec();
}

async function bulkLookupEquipment(uuids) {
  const normalizedUuids = normalizeUuidList(uuids);
  const redis = await getRedis();
  const cached = await readCachedEquipment(redis, normalizedUuids);
  const dbResults = await queryEquipment(cached.misses);

  await writeCachedEquipment(redis, dbResults);

  const found = new Set([
    ...cached.results.map((item) => item.playerUuid),
    ...dbResults.map((item) => item.playerUuid)
  ]);
  const missing = normalizedUuids.filter((uuid) => !found.has(uuid));

  return {
    results: [...cached.results, ...dbResults],
    missing
  };
}

module.exports = {
  bulkLookupEquipment,
  normalizeUuidList
};
