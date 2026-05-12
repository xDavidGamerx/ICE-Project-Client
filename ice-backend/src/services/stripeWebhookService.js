const Stripe = require("stripe");
const pool = require("../db/pool");
const { getRedis } = require("../db/redisClient");
const env = require("../config/env");

const stripe = env.stripeSecretKey ? new Stripe(env.stripeSecretKey) : null;

function requireStripeConfig() {
  if (!stripe || !env.stripeWebhookSecret) {
    const error = new Error("stripe_not_configured");
    error.statusCode = 500;
    throw error;
  }
}

function constructStripeEvent(rawBody, signature) {
  requireStripeConfig();
  try {
    return stripe.webhooks.constructEvent(rawBody, signature, env.stripeWebhookSecret);
  } catch (error) {
    error.statusCode = 400;
    error.message = "invalid_stripe_signature";
    throw error;
  }
}

function extractPurchaseMetadata(paymentIntent) {
  const metadata = paymentIntent.metadata || {};
  const cosmeticId = Number(metadata.cosmetic_id);

  if (!metadata.player_uuid || !Number.isInteger(cosmeticId)) {
    const error = new Error("invalid_payment_metadata");
    error.statusCode = 400;
    throw error;
  }

  return {
    playerUuid: metadata.player_uuid,
    cosmeticId,
    equipSlot: metadata.equip_slot || null
  };
}

async function invalidateEquipmentCache(playerUuid) {
  try {
    const redis = await getRedis();
    await redis.del(`equipment:${playerUuid}`);
  } catch (error) {
    console.error("Failed to invalidate equipment cache:", error.message);
  }
}

function isSerializationFailure(error) {
  return error && error.code === "40001";
}

async function processPaymentSucceededTransaction(event) {
  const paymentIntent = event.data.object;
  const metadata = extractPurchaseMetadata(paymentIntent);
  const providerCreatedAt = Number(event.created || 0);
  const client = await pool.connect();
  let inserted = false;

  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");

    const latestEvent = await client.query(
      `
        SELECT provider_created_at
        FROM payment_events
        WHERE payment_intent_id = $1
        ORDER BY provider_created_at DESC, processed_at DESC
        LIMIT 1
      `,
      [paymentIntent.id]
    );

    if (latestEvent.rowCount > 0) {
      const latestCreatedAt = Number(latestEvent.rows[0].provider_created_at || 0);

      if (providerCreatedAt > 0 && latestCreatedAt > providerCreatedAt) {
        await client.query("COMMIT");
        return { processed: false, reason: "stale_payment_event" };
      }
    }

    const eventInsert = await client.query(
      `
        INSERT INTO payment_events (
          provider,
          provider_event_id,
          payment_intent_id,
          player_uuid,
          event_type,
          provider_created_at,
          status,
          raw_event
        )
        VALUES ('STRIPE', $1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (provider_event_id) DO NOTHING
        RETURNING id
      `,
      [
        event.id,
        paymentIntent.id,
        metadata.playerUuid,
        event.type,
        providerCreatedAt,
        paymentIntent.status,
        JSON.stringify(event)
      ]
    );

    inserted = eventInsert.rowCount === 1;

    if (!inserted) {
      await client.query("COMMIT");
      return { processed: false, reason: "duplicate_event" };
    }

    const player = await client.query(
      "SELECT id FROM players WHERE player_uuid = $1 LIMIT 1",
      [metadata.playerUuid]
    );

    if (player.rowCount === 0) {
      const error = new Error("player_not_found");
      error.statusCode = 404;
      throw error;
    }

    await client.query(
      `
        INSERT INTO player_cosmetic_ownership (
          player_id,
          cosmetic_id,
          provider_payment_id
        )
        VALUES ($1, $2, $3)
        ON CONFLICT (player_id, cosmetic_id) DO NOTHING
      `,
      [player.rows[0].id, metadata.cosmeticId, paymentIntent.id]
    );

    if (metadata.equipSlot) {
      const allowedSlots = new Set(["hat", "wing", "cape", "shirt", "pants", "shoes"]);

      if (!allowedSlots.has(metadata.equipSlot)) {
        const error = new Error("invalid_equip_slot");
        error.statusCode = 400;
        throw error;
      }

      await client.query(
        `
          UPDATE player_cosmetics
          SET ${metadata.equipSlot}_id = $1, updated_at = CURRENT_TIMESTAMP
          WHERE player_id = $2
        `,
        [metadata.cosmeticId, player.rows[0].id]
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  await invalidateEquipmentCache(metadata.playerUuid);

  return { processed: true };
}

async function processPaymentSucceeded(event) {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await processPaymentSucceededTransaction(event);
    } catch (error) {
      if (!isSerializationFailure(error) || attempt === maxAttempts) {
        throw error;
      }
    }
  }

  return { processed: false, reason: "serialization_retry_exhausted" };
}

async function processStripeEvent(event) {
  if (event.type === "payment_intent.succeeded") {
    return processPaymentSucceeded(event);
  }

  return { processed: false, reason: "ignored_event_type" };
}

module.exports = {
  constructStripeEvent,
  processStripeEvent
};
