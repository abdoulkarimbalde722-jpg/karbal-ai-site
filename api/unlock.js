/* KARBAL AI — /api/unlock : vérifie un code d'accès et renvoie le fichier du produit.
   Le SHA-256 du code formaté (KBL-XXXX-XXXX-XXXX) est comparé aux empreintes du serveur (api/_lib/codes.js).
   Aucune empreinte ni aucun lien de fichier n'est envoyé au navigateur avant validation. */

const crypto = require("node:crypto");
const CODES = require("./_lib/codes.js");
const {
  KEY_TO_SLUG,
  CATEGORY_NAMES,
  VIDEOS,
  mediaUrl,
  getProductByKey,
  getProduct
} = require("./_lib/products.js");
const store = require("./_lib/store.js");

// empreinte -> clé produit (e1..e9, pk)
const HASH_MAP = new Map();
for (const key of Object.keys(CODES)) {
  for (const h of CODES[key]) HASH_MAP.set(h, key);
}

// codes ajoutés hors redéploiement : variable KARBAL_CODES_EXTRA = {"<hash>":"<slug ou clé>", ...}
function extraCodes() {
  const raw = process.env.KARBAL_CODES_EXTRA || "";
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed)) {
      const out = {};
      for (const line of parsed) {
        const [h, p] = String(line).split(":");
        if (h && p) out[h.trim().toLowerCase()] = p.trim();
      }
      return out;
    }
  } catch (e) {
    console.error("KARBAL_CODES_EXTRA illisible", e.message);
  }
  return {};
}

// limitation des tentatives : 20 par IP sur 10 minutes (mémoire de l'instance)
const attempts = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 20;

function rateLimited(ip) {
  const now = Date.now();
  const cur = attempts.get(ip);
  if (!cur || cur.reset < now) {
    attempts.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  cur.count += 1;
  return cur.count > MAX_ATTEMPTS;
}

function formatCode(raw) {
  let clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.startsWith("KBL")) clean = clean.slice(3);
  if (!/^[A-Z0-9]{12}$/.test(clean)) return null;
  return "KBL-" + clean.slice(0, 4) + "-" + clean.slice(4, 8) + "-" + clean.slice(8, 12);
}

function sha256(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === "object") return resolve(req.body);
    if (typeof req.body === "string" && req.body) {
      try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); }
    }
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 10000) req.destroy();
    });
    req.on("end", () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: "Méthode non autorisée." }));
  }

  const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "inconnu");
  if (rateLimited(ip)) {
    res.statusCode = 429;
    return res.end(JSON.stringify({ ok: false, error: "Trop de tentatives. Réessaie dans quelques minutes." }));
  }

  const body = await readBody(req);
  const formatted = formatCode(body.code || body.access_code || "");
  if (!formatted) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: "Format de code invalide. Attendu : KBL-XXXX-XXXX-XXXX." }));
  }

  const hash = sha256(formatted);

  // 1) empreintes livrées avec le site
  let product = null;
  let sourceKey = HASH_MAP.get(hash) || null;

  // 2) empreintes ajoutées par variable d'environnement
  if (!sourceKey) {
    const extra = extraCodes();
    if (extra[hash]) sourceKey = extra[hash];
  }
  if (sourceKey) product = getProductByKey(sourceKey) || getProduct(sourceKey);

  // 3) codes générés depuis /admin et enregistrés dans la base KV
  if (!product && store.isConfigured()) {
    try {
      const slug = await store.cmd(["GET", "karbal:code:" + hash]);
      if (slug) product = getProduct(String(slug));
    } catch (e) {
      console.error("store lookup", e.message);
    }
  }

  if (!product) {
    res.statusCode = 404;
    return res.end(JSON.stringify({ ok: false, error: "Code invalide. Vérifie le code d'accès reçu sur WhatsApp." }));
  }

  if (!product.file) {
    res.statusCode = 409;
    return res.end(JSON.stringify({ ok: false, error: "Le fichier de ce produit n'est pas encore disponible. Écris à KARBAL AI sur WhatsApp au +224 626 95 70 54." }));
  }

  // usage unique si une base est configurée : SET NX atomique
  if (store.isConfigured()) {
    try {
      const fresh = await store.cmd(["SET", "karbal:used:" + hash, new Date().toISOString(), "NX"]);
      if (fresh === null) {
        res.statusCode = 410;
        return res.end(JSON.stringify({ ok: false, error: "Ce code d'accès a déjà été utilisé." }));
      }
    } catch (e) {
      console.error("store consume", e.message);
      // la base ne répond pas : on ne bloque pas un client qui a payé
    }
  }

  const video = VIDEOS[product.category] ? mediaUrl(VIDEOS[product.category]) : null;

  res.statusCode = 200;
  return res.end(JSON.stringify({
    ok: true,
    title: product.title,
    kind: product.kind,
    url: mediaUrl(product.file),
    category: CATEGORY_NAMES[product.category] || product.category,
    video
  }));
};
