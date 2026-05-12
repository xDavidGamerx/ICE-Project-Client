const express = require("express");
const authenticateJwt = require("../middleware/authenticateJwt");
const validateClientBrand = require("../middleware/validateClientBrand");
const cosmeticsService = require("../services/cosmeticsService");

const router = express.Router();
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get(
  "/:uuid/equipment",
  authenticateJwt,
  validateClientBrand,
  async (req, res, next) => {
    const { uuid } = req.params;

    if (!uuidPattern.test(uuid)) {
      return res.status(400).json({ error: "invalid_uuid" });
    }

    try {
      const equipment = await cosmeticsService.getEquipmentByPlayerUuid(uuid);

      if (!equipment) {
        return res.status(404).json({ error: "player_not_found" });
      }

      return res.json(equipment);
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
