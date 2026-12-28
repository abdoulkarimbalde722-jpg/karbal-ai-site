/* KARBAL AI — /api/admin : connexion par mot de passe (variable ADMIN_PASSWORD), commandes et génération de codes.
   Jeton signé HMAC-SHA256 (mot de passe comme clé), valable 12 h, conservé en sessionStorage côté navigateur. */

const crypto = require("node:crypto");
const { getProduct } = require("./_lib/products.js");
const store = require("./_lib/store.js");

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans I, O, 0, 1
const attempts = new Map(); // limitation des essais de mot de passe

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

function adminPassword() {
  return process.env.ADMIN_PASSWORD || "";
}

function sign(payload, secret) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

function makeToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + 12 * 60 * 60 * 1000 })).toString("base64url");
  return payload + "." + sign(payload, adminPassword());
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || token.indexOf(".") === -1) return false;
  const [payload, sig] = token.split(".");
  const expected = sign(payload, adminPassword());
  const a = Buffer.from(String(sig));
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.exp > Date.now();
  } catch (e) {
    return false;
  }
}

function generateCode() {
  const bytes = crypto.randomBytes(12);
  let raw = "";
  for (let i = 0; i < 12; i++) raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return "KBL-" + raw.slice(0, 4) + "-" + raw.slice(4, 8) + "-" + raw.slice(8, 12);
}

function sha256(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

async function overview() {
  const out = { store: store.isConfigured() ? "ok" : "none", orders: [], codes: [] };
  if (!store.isConfigured()) return out;
  try {
    const orders = await store.cmd(["LRANGE", "karbal:orders", "0", "49"]);
    out.orders = (orders || []).map((s) => { try { return JSON.parse(s); } catch (e) { return null; } }).filter(Boolean);
    const codes = await store.cmd(["LRANGE", "karbal:codes", "0", "49"]);
    const list = (codes || []).map((s) => { try { return JSON.parse(s); } catch (e) { return null; } }).filter(Boolean);
    if (list.length) {
      const used = await store.cmd(["MGET"].concat(list.map((c) => "karbal:used:" + c.hash)));
      list.forEach((c, i) => { c.used = !!(used && used[i]); });
    }
    out.codes = list;
  } catch (e) {
    console.error("admin overview", e.message);
    out.store = "erreur";
  }
  return out;
}

async function createCode(slug) {
  const product = getProduct(slug);
  if (!product) return { status: 400, body: { ok: false, error: "Produit inconnu." } };

  const code = generateCode();
  const hash = sha256(code);
  const now = new Date().toISOString();

  if (!store.isConfigured()) {
    return {
      status: 200,
      body: {
        ok: true,
        saved: false,
        code,
        env_line: '"' + hash + '": "' + product.slug + '"',
        note: "Base non configurée : ajoute cette ligne dans la variable KARBAL_CODES_EXTRA (objet JSON) puis redéploie."
      }
    };
  }

  try {
    await store.cmd(["SET", "karbal:code:" + hash, product.slug]);
    await store.cmd(["LPUSH", "karbal:codes", JSON.stringify({
      code, slug: product.slug, product: product.title, hash, created_at: now
    })]);
    await store.cmd(["LTRIM", "karbal:codes", "0", "499"]);
    return { status: 200, body: { ok: true, saved: true, code, env_line: '"' + hash + '": "' + product.slug + '"' } };
  } catch (e) {
    console.error("admin create code", e.message);
    return { status: 500, body: { ok: false, error: "La base n'a pas répondu. Réessaie dans un instant." } };
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: "Méthode non autorisée." }));
  }
  if (!adminPassword()) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ ok: false, error: "Admin non configuré : ajoute la variable ADMIN_PASSWORD au projet." }));
  }

  const body = await readBody(req);

  if (body.action === "login") {
    const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "inconnu");
    const now = Date.now();
    const cur = attempts.get(ip);
    if (cur && cur.reset > now && cur.count >= 10) {
      res.statusCode = 429;
      return res.end(JSON.stringify({ ok: false, error: "Trop de tentatives. Patiente quelques minutes." }));
    }
    const given = String(body.password || "");
    const expected = adminPassword();
    const ga = crypto.createHash("sha256").update(given).digest();
    const ea = crypto.createHash("sha256").update(expected).digest();
    const ok = crypto.timingSafeEqual(ga, ea);
    if (!ok) {
      if (!cur || cur.reset < now) attempts.set(ip, { count: 1, reset: now + 10 * 60 * 1000 });
      else cur.count += 1;
      res.statusCode = 401;
      return res.end(JSON.stringify({ ok: false, error: "Mot de passe incorrect." }));
    }
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, token: makeToken() }));
  }

  const auth = String(req.headers["authorization"] || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!verifyToken(token)) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ ok: false, error: "Session expirée." }));
  }

  if (body.action === "overview") {
    const data = await overview();
    res.statusCode = 200;
    return res.end(JSON.stringify(Object.assign({ ok: true }, data)));
  }

  if (body.action === "generate_code") {
    const out = await createCode(String(body.slug || ""));
    res.statusCode = out.status;
    return res.end(JSON.stringify(out.body));
  }

  res.statusCode = 400;
  return res.end(JSON.stringify({ ok: false, error: "Action inconnue." }));
};
