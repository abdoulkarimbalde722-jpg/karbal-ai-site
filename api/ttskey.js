/* KARBAL AI — /api/ttskey : remise de la cle Gemini au service KARBAL Voix (Cloudflare Worker).
   Route temporaire : acces par ?k=<jeton> ou en-tete x-tts-token ; seule l'empreinte SHA-256 du jeton est ici.
   Sans le jeton, la route repond 404. Aucune valeur sensible n'est ecrite dans ce fichier. */

const crypto = require("node:crypto");
const assistant = require("./_lib/assistant.js");

const TOKEN_SHA256 = "5533dcd8e12953d44ec377f2b3985707a93cec68a0854c86fb248d88012e97cb";

function sha256(text) {
  return crypto.createHash("sha256").update(String(text), "utf8").digest("hex");
}

function okToken(token) {
  const t = String(token || "").trim();
  if (t.length < 16 || t.length > 120) return false;
  const got = Buffer.from(sha256(t), "hex");
  const want = Buffer.from(TOKEN_SHA256, "hex");
  if (got.length !== want.length) return false;
  try { return crypto.timingSafeEqual(got, want); } catch (e) { return false; }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  const token = String((req.query && req.query.k) || req.headers["x-tts-token"] || "");
  if (!okToken(token)) {
    res.statusCode = 404;
    return res.end(JSON.stringify({ ok: false, error: "not_found" }));
  }
  try {
    const info = await assistant.getGeminiKey();
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: !!info.key, key: info.key || "", source: info.source || "none" }));
  } catch (e) {
    res.statusCode = 500;
    return res.end(JSON.stringify({ ok: false, error: "read_failed" }));
  }
};
