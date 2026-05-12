const env = require("../config/env");

function validateClientBrand(req, res, next) {
  const headerBrand = req.header("x-ice-client-brand");
  const signedBrand = req.auth && req.auth.client_brand;

  if (!headerBrand || !signedBrand) {
    return res.status(403).json({ error: "missing_client_brand" });
  }

  if (headerBrand !== signedBrand) {
    return res.status(403).json({ error: "client_brand_mismatch" });
  }

  if (!env.allowedClientBrands.includes(signedBrand)) {
    return res.status(403).json({ error: "unsupported_client_brand" });
  }

  return next();
}

module.exports = validateClientBrand;
