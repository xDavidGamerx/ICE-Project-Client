const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const env = require("./config/env");
const authRoutes = require("./routes/authRoutes");
const captureRawBody = require("./middleware/captureRawBody");
const equipmentRoutes = require("./routes/equipmentRoutes");
const playerRoutes = require("./routes/playerRoutes");
const stripeWebhookRoutes = require("./routes/stripeWebhookRoutes");

const app = express();

app.set("trust proxy", env.trustProxy === "false" ? false : env.trustProxy);
app.use(helmet());
app.use(cors());
app.use("/api/webhooks/stripe", express.raw({ type: "application/json" }), stripeWebhookRoutes);
app.use(express.json({ verify: captureRawBody }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRoutes);
app.use("/api/v1/equipment", equipmentRoutes);
app.use("/api/v1/player", playerRoutes);

app.use((req, res) => {
  res.status(404).json({ error: "not_found" });
});

app.use((error, _req, res, _next) => {
  if (!error.statusCode || error.statusCode >= 500) {
    console.error(error);
  }
  const payload = {
    error: error.statusCode ? error.message : "internal_server_error"
  };

  if (error.details) {
    payload.details = error.details;
  }

  res.status(error.statusCode || 500).json(payload);
});

module.exports = app;
