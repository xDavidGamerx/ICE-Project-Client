const jwt = require("jsonwebtoken");
const env = require("../config/env");

function authenticateJwt(req, res, next) {
  const authorization = req.header("authorization");

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({ error: "missing_bearer_token" });
  }

  const token = authorization.slice("Bearer ".length);

  try {
    req.auth = jwt.verify(token, env.jwtSecret, {
      issuer: env.jwtIssuer,
      audience: env.jwtAudience
    });

    return next();
  } catch (error) {
    return res.status(401).json({ error: "invalid_or_expired_token" });
  }
}

module.exports = authenticateJwt;
