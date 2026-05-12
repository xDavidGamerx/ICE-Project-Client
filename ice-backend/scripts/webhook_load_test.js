const { randomUUID } = require("crypto");
const pool = require("../src/db/pool");
const stripeWebhookService = require("../src/services/stripeWebhookService");

const CONCURRENT_EVENTS = Number(process.env.WEBHOOK_LOAD_EVENTS || 50);

function buildStripeEvent({ index, playerUuid, cosmeticId }) {
  return {
    id: `evt_load_${Date.now()}_${index}_${randomUUID()}`,
    type: "payment_intent.succeeded",
    created: Math.floor(Date.now() / 1000) + index,
    data: {
      object: {
        id: `pi_load_${Date.now()}_${index}_${randomUUID()}`,
        status: "succeeded",
        metadata: {
          player_uuid: playerUuid,
          cosmetic_id: String(cosmeticId),
          equip_slot: "hat"
        }
      }
    }
  };
}

async function seedLoadTestData() {
  const playerUuid = randomUUID();
  const username = `load_${Date.now().toString().slice(-10)}`.slice(0, 16);

  const playerResult = await pool.query(
    `
      INSERT INTO players (username, uuid_type, player_uuid, password_hash)
      VALUES ($1, 'ICE', $2, '$2b$12$W6JYvIiwp7qFHyQFzIYqtehLxsSnw4JxQKpE1qE6XvX7YQ7msDUZq')
      RETURNING id, player_uuid
    `,
    [username, playerUuid]
  );

  const assetResult = await pool.query(
    `
      INSERT INTO cosmetic_assets (
        cosmetic_type,
        display_name,
        asset_key,
        model_url,
        texture_url,
        sha256,
        size_bytes,
        width,
        height,
        asset_version
      )
      VALUES (
        'HAT',
        'Load Test Hat',
        $1,
        'https://cdn.ice.example/models/load-test-hat.json',
        'https://cdn.ice.example/textures/load-test-hat.png',
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        1024,
        64,
        64,
        1
      )
      RETURNING id
    `,
    [`load_test_hat_${Date.now()}`]
  );

  await pool.query(
    `
      INSERT INTO player_cosmetics (player_id)
      VALUES ($1)
      ON CONFLICT (player_id) DO NOTHING
    `,
    [playerResult.rows[0].id]
  );

  return {
    cosmeticId: assetResult.rows[0].id,
    playerId: playerResult.rows[0].id,
    playerUuid: playerResult.rows[0].player_uuid
  };
}

async function summarize({ playerId, playerUuid }) {
  const events = await pool.query(
    "SELECT COUNT(*)::int AS count FROM payment_events WHERE player_uuid = $1",
    [playerUuid]
  );
  const ownership = await pool.query(
    "SELECT COUNT(*)::int AS count FROM player_cosmetic_ownership WHERE player_id = $1",
    [playerId]
  );
  const equipment = await pool.query(
    "SELECT hat_id FROM player_cosmetics WHERE player_id = $1",
    [playerId]
  );

  return {
    equipmentHatId: equipment.rows[0] ? equipment.rows[0].hat_id : null,
    paymentEvents: events.rows[0].count,
    ownershipRows: ownership.rows[0].count
  };
}

async function main() {
  const seed = await seedLoadTestData();
  const startedAt = Date.now();
  const events = Array.from({ length: CONCURRENT_EVENTS }, (_, index) =>
    buildStripeEvent({
      index,
      playerUuid: seed.playerUuid,
      cosmeticId: seed.cosmeticId
    })
  );

  const results = await Promise.allSettled(
    events.map((event) => stripeWebhookService.processStripeEvent(event))
  );
  const summary = await summarize(seed);
  const rejected = results.filter((result) => result.status === "rejected");

  console.log(
    JSON.stringify(
      {
        durationMs: Date.now() - startedAt,
        eventsSubmitted: CONCURRENT_EVENTS,
        fulfilled: results.length - rejected.length,
        rejected: rejected.length,
        rejectedReasons: rejected.map((result) => result.reason.message),
        ...summary
      },
      null,
      2
    )
  );

  await pool.end();

  if (rejected.length > 0) {
    process.exitCode = 1;
  }
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
