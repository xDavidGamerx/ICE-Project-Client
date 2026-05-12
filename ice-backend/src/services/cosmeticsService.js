const pool = require("../db/pool");

async function getEquipmentByPlayerUuid(playerUuid) {
  const result = await pool.query(
    `
      SELECT
        p.player_uuid,
        pc.hat_id,
        pc.wing_id,
        pc.cape_id
      FROM players p
      LEFT JOIN player_cosmetics pc ON pc.player_id = p.id
      WHERE p.player_uuid = $1
      LIMIT 1
    `,
    [playerUuid]
  );

  if (result.rowCount === 0) {
    return null;
  }

  const row = result.rows[0];

  return {
    playerUuid: row.player_uuid,
    equipment: {
      hatId: row.hat_id,
      wingId: row.wing_id,
      capeId: row.cape_id
    }
  };
}

module.exports = {
  getEquipmentByPlayerUuid
};
