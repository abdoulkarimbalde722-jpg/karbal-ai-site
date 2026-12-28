/* KARBAL AI — jeton de la page sécurisée /configurer.
   Seule l'empreinte SHA-256 du jeton est écrite ici (le jeton lui-même n'est que dans le lien personnel envoyé à Karim).
   Pour changer de lien : remplacer SETUP_TOKEN_SHA256 par le sha256 hexadécimal du nouveau jeton. */

const crypto = require("node:crypto");

const SETUP_TOKEN_SHA256 = "d63452fc76b3fda563b11fa59b70a4b2c007a7656e4d75095689721f307bac51";

function sha256(text) {
  return crypto.createHash("sha256").update(String(text), "utf8").digest("hex");
}

function verifySetupToken(token) {
  const t = String(token || "").trim();
  if (t.length < 16 || t.length > 120) return false;
  const got = Buffer.from(sha256(t), "hex");
  const want = Buffer.from(SETUP_TOKEN_SHA256, "hex");
  if (got.length !== want.length) return false;
  try {
    return crypto.timingSafeEqual(got, want);
  } catch (e) {
    return false;
  }
}

module.exports = { verifySetupToken };
