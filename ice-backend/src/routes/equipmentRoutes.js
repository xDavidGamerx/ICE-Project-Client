const express = require("express");
const enforceBulkRateLimit = require("../middleware/enforceBulkRateLimit");
const validateHmacSignature = require("../middleware/validateHmacSignature");
const equipmentBulkService = require("../services/equipmentBulkService");

const router = express.Router();

router.post("/bulk", validateHmacSignature, enforceBulkRateLimit, async (req, res, next) => {
  try {
    const result = await equipmentBulkService.bulkLookupEquipment(req.body.uuids);

    return res.json(result);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
