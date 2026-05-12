const { createClient } = require("redis");
const env = require("../config/env");

const redis = createClient({
  url: env.redisUrl
});

redis.on("error", (error) => {
  console.error("Redis error:", error.message);
});

async function getRedis() {
  if (!redis.isOpen) {
    await redis.connect();
  }

  return redis;
}

module.exports = {
  getRedis
};
