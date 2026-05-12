const crypto = require("crypto");

function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function buildCanonicalString({
  method,
  path,
  bodyHash,
  timestamp,
  nonce,
  clientBrand,
  instanceId
}) {
  return [
    method.toUpperCase(),
    path,
    bodyHash,
    String(timestamp),
    nonce,
    clientBrand,
    instanceId
  ].join("\n");
}

function signCanonicalString(canonicalString, sessionSecret) {
  return crypto
    .createHmac("sha256", sessionSecret)
    .update(canonicalString)
    .digest("hex");
}

function signaturesMatch(expectedHex, receivedHex) {
  if (
    typeof expectedHex !== "string" ||
    typeof receivedHex !== "string" ||
    !/^[a-f0-9]{64}$/i.test(receivedHex)
  ) {
    return false;
  }

  const expected = Buffer.from(expectedHex, "hex");
  const received = Buffer.from(receivedHex, "hex");

  if (expected.length !== received.length) {
    return false;
  }

  return crypto.timingSafeEqual(expected, received);
}

module.exports = {
  buildCanonicalString,
  sha256Hex,
  signCanonicalString,
  signaturesMatch
};
