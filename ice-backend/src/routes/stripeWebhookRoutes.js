const express = require("express");
const stripeWebhookService = require("../services/stripeWebhookService");
const { enqueueStripeEvent } = require("../queues/stripeWebhookQueue");

const router = express.Router();

router.post("/", async (req, res, next) => {
  try {
    const signature = req.header("stripe-signature");

    if (!signature) {
      return res.status(400).json({ error: "missing_stripe_signature" });
    }

    const event = stripeWebhookService.constructStripeEvent(req.body, signature);
    const job = await enqueueStripeEvent(event);

    return res.json({
      received: true,
      queued: true,
      jobId: job.id
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
