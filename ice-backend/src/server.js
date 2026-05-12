const app = require("./app");
const env = require("./config/env");
const { startStripeWebhookWorker } = require("./workers/stripeWebhookWorker");

startStripeWebhookWorker();

app.listen(env.port, () => {
  console.log(`ICE backend listening on port ${env.port}`);
});
