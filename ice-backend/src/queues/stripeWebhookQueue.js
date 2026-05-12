const { Queue } = require("bullmq");
const IORedis = require("ioredis");
const env = require("../config/env");

const connection = new IORedis(env.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: null
});

const stripeWebhookQueue = new Queue("ice-stripe-webhooks", {
  connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: {
      type: "exponential",
      delay: 1000
    },
    removeOnComplete: {
      age: 86400,
      count: 1000
    },
    removeOnFail: {
      age: 604800,
      count: 5000
    }
  }
});

async function enqueueStripeEvent(event) {
  const playerUuid = event.data && event.data.object
    ? event.data.object.metadata && event.data.object.metadata.player_uuid
    : null;

  return stripeWebhookQueue.add(
    "stripe-event",
    {
      event,
      playerUuid,
      enqueuedAt: Date.now()
    },
    {
      jobId: event.id
    }
  );
}

module.exports = {
  connection,
  enqueueStripeEvent,
  stripeWebhookQueue
};
