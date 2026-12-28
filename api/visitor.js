/* KARBAL AI — /api/visitor : note le dernier produit consulté par un visiteur (identifiant anonyme localStorage).
   POST { vid, slug } (ou { vid, page }) -> { ok }
   Ne garde rien de sensible : ni téléphone, ni e-mail, ni adresse. Ne fait rien tant que l'assistant n'est pas activé. */

const assistant = require("./_lib/assistant.js");
const visitors = require("./_lib/visitors.js");
const { getProduct } = require("./_lib/products.js");

const hits = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 60;

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || "inconnu";
}

function rateLimited(ip) {
  const now = Date.now();
  const cur = hits.get(ip);
  if (!cur || cur.reset < now) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  cur.count += 1;
  return cur.count > MAX_HITS;
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === "object") return resolve(req.body);
    if (typeof req.body === "string" && req.body) {
      try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); }
    }
    let data = "";
    req.on("data", (chunk) => { data += chunk; if (data.length > 4000) req.destroy(); });
    req.on("end", () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

function send(res, status, payload) {
  res.statusCode = status;
  return res.end(JSON.stringify(payload));
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    return send(res, 405, { ok: false, error: "Méthode non autorisée." });
  }
  if (rateLimited(clientIp(req))) {
    return send(res, 429, { ok: false, error: "Trop de requêtes." });
  }

  const body = await readBody(req);
  const vid = visitors.validVid(body.vid);
  if (!vid) return send(res, 400, { ok: false, error: "Visiteur inconnu." });

  const product = body.slug ? getProduct(String(body.slug)) : null;
  if (!product) return send(res, 400, { ok: false, error: "Produit inconnu." });

  try {
    const active = await assistant.isActive();
    if (!active) return send(res, 200, { ok: true, skipped: true });
    await visitors.touch(vid, { slug: product.slug });
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error("visitor", e && e.message);
    return send(res, 200, { ok: false, error: "Enregistrement impossible." });
  }
};
