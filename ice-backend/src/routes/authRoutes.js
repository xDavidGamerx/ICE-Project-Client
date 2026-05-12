const express = require("express");
const authService = require("../services/authService");

const router = express.Router();

router.get("/time", (_req, res) => {
  res.json({
    serverTime: Math.floor(Date.now() / 1000)
  });
});

router.post("/register", async (req, res, next) => {
  try {
    const session = await authService.registerPlayer(req.body, req.ip);

    return res.status(201).json({
      token: session.token,
      tokenType: "Bearer",
      iceBootstrap: session.iceBootstrap || null,
      playerUuid: session.playerUuid,
      username: session.username
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const session = await authService.loginPlayer(req.body, req.ip);

    return res.json({
      token: session.token,
      tokenType: "Bearer",
      iceBootstrap: session.iceBootstrap || null,
      playerUuid: session.playerUuid,
      username: session.username
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/bootstrap", async (req, res, next) => {
  try {
    const { bootstrapToken, clientBrand, launcherSessionId } = req.body;

    if (
      typeof bootstrapToken !== "string" ||
      typeof clientBrand !== "string" ||
      typeof launcherSessionId !== "string"
    ) {
      await authService.recordBootstrapFailure(req.ip, "invalid_bootstrap_body");
      return res.status(401).json({ error: "invalid_bootstrap_token" });
    }

    const iceSession = await authService.exchangeBootstrapToken({
      bootstrapToken,
      clientBrand,
      launcherSessionId,
      requestIp: req.ip
    });

    return res.json({ iceSession });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
