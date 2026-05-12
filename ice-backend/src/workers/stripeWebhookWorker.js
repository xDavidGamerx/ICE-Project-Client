const { Worker } = require("bullmq");
const stripeWebhookService = require("../services/stripeWebhookService");
const { connection } = require("../queues/stripeWebhookQueue");

let worker;

function startStripeWebhookWorker() {
  if (worker) {
    return worker;
  }

  worker = new Worker(
    "ice-stripe-webhooks",
    async (job) => {
      return stripeWebhookService.processStripeEvent(job.data.event);
    },
    {
      connection,
      concurrency: Number(process.env.STRIPE_WEBHOOK_WORKER_CONCURRENCY || 1),
      lockDuration: Number(process.env.STRIPE_WEBHOOK_JOB_LOCK_MS || 30000)
    }
  );

  worker.on("failed", (job, error) => {
    console.error(
      `Stripe webhook job failed: ${job ? job.id : "unknown"} ${error.message}`
    );
  });

  worker.on("error", (error) => {
    console.error("Stripe webhook worker error:", error.message);
  });

  return worker;
}

module.exports = {
  startStripeWebhookWorker
};
