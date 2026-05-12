const jwt = require("jsonwebtoken");
const env = require("../config/env");

function issuePlayerToken(player, clientBrand) {
  return jwt.sign(
    {
      client_brand: clientBrand,
      username: player.username
    },
    env.jwtSecret,
    {
      subject: player.player_uuid,
      issuer: env.jwtIssuer,
      audience: env.jwtAudience,
      expiresIn: env.jwtExpiresIn
    }
  );
}

module.exports = {
  issuePlayerToken
};
