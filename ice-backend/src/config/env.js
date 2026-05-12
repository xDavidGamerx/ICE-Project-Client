const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const required = ["DATABASE_URL", "JWT_SECRET"];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

const allowedClientBrands = (process.env.ALLOWED_CLIENT_BRANDS || "")
  .split(",")
  .map((brand) => brand.trim())
  .filter(Boolean);

const bcryptRounds = Number(process.env.BCRYPT_ROUNDS || 12);

if (!Number.isInteger(bcryptRounds) || bcryptRounds < 12) {
  throw new Error("BCRYPT_ROUNDS must be an integer greater than or equal to 12");
}

module.exports = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || "development",
  trustProxy: process.env.TRUST_PROXY || "false",
  databaseUrl: process.env.DATABASE_URL,
  dbSsl: process.env.DB_SSL === "true",
  jwtSecret: process.env.JWT_SECRET,
  jwtIssuer: process.env.JWT_ISSUER || "ice-web",
  jwtAudience: process.env.JWT_AUDIENCE || "ice-api",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "2h",
  loginMinResponseMs: Number(process.env.LOGIN_MIN_RESPONSE_MS || 450),
  bcryptRounds,
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  iceSessionTtlSeconds: Number(process.env.ICE_SESSION_TTL_SECONDS || 3600),
  iceBootstrapTtlSeconds: Number(process.env.ICE_BOOTSTRAP_TTL_SECONDS || 30),
  iceHmacMaxSkewSeconds: Number(process.env.ICE_HMAC_MAX_SKEW_SECONDS || 60),
  iceHmacNonceTtlSeconds: Number(process.env.ICE_HMAC_NONCE_TTL_SECONDS || 120),
  iceBulkIpLimitPerMinute: Number(process.env.ICE_BULK_IP_LIMIT_PER_MINUTE || 300),
  iceBulkSessionLimitPerMinute: Number(process.env.ICE_BULK_SESSION_LIMIT_PER_MINUTE || 120),
  iceBulkPlayerLimitPerMinute: Number(process.env.ICE_BULK_PLAYER_LIMIT_PER_MINUTE || 120),
  iceHmacFailureLimit: Number(process.env.ICE_HMAC_FAILURE_LIMIT || 5),
  iceHmacFailureWindowSeconds: Number(process.env.ICE_HMAC_FAILURE_WINDOW_SECONDS || 60),
  iceBootstrapFailureTtlSeconds: Number(
    process.env.ICE_BOOTSTRAP_FAILURE_TTL_SECONDS || 86400
  ),
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  allowedClientBrands
};
