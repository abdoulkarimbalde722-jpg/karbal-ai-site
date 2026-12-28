/* KARBAL AI — /api/order : enregistre une intention de commande (« J'ai payé ») quand une base KV est configurée.
   Sans base, la réponse reste ok (la commande part quand même sur WhatsApp), simplement non enregistrée ici. */

const crypto = require("node:crypto");
const { getProduct } = require("./_lib/products.js");
const store = require("./_lib/store.js");

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === "object") return resolve(req.body);
    if (typeof req.body === "string" && req.body) {
      try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); }
    }
    let data = "";
    req.on("data", (chunk) => { data += chunk; if (data.length > 20000) req.destroy(); });
    req.on("end", () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

function reference() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = "" + d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate());
  return "KB-" + stamp + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: "Méthode non autorisée." }));
  }

  const body = await readBody(req);
  const product = getProduct(String(body.slug || ""));
  if (!product) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: "Produit inconnu." }));
  }

  const allowed = ["orange", "wave", "ymo"];
  const method = allowed.indexOf(String(body.method || "orange")) !== -1 ? String(body.method) : "orange";

  const record = {
    reference: reference(),
    slug: product.slug,
    title: product.title,
    price: product.price,
    method,
    name: String(body.name || "").slice(0, 80),
    phone: String(body.phone || "").slice(0, 30),
    status: "en attente",
    created_at: new Date().toISOString()
  };

  let saved = false;
  if (store.isConfigured()) {
    try {
      await store.cmd(["LPUSH", "karbal:orders", JSON.stringify(record)]);
      await store.cmd(["LTRIM", "karbal:orders", "0", "499"]);
      saved = true;
    } catch (e) {
      console.error("order save", e.message);
    }
  }

  res.statusCode = 200;
  return res.end(JSON.stringify({ ok: true, saved, reference: record.reference }));
};
