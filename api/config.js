/* KARBAL AI — /api/config : page sécurisée du propriétaire pour enregistrer la clé Gemini de l'assistant.
   Accès : en-tête « x-setup-token » (le jeton n'est que dans le lien personnel, son empreinte SHA-256 est dans api/_lib/setup-token.js).
   GET  -> { ok, configured, source: "env" | "store" | "none" }
   POST { key } -> vérifie la clé auprès de Google puis l'enregistre dans la base privée du site (karbal:secret:gemini). */

const assistant = require("./_lib/assistant.js");
const { verifySetupToken } = require("./_lib/setup-token.js");

const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 12;

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || "inconnu";
}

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

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === "object") return resolve(req.body);
    if (typeof req.body === "string" && req.body) {
      try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); }
    }
    let data = "";
    req.on("data", (chunk) => { data += chunk; if (data.length > 8000) req.destroy(); });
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

function tokenFrom(req) {
  return String(req.headers["x-setup-token"] || "").trim();
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");

  if (req.method !== "GET" && req.method !== "POST") {
    return send(res, 405, { ok: false, error: "Méthode non autorisée." });
  }
  if (rateLimited(clientIp(req))) {
    return send(res, 429, { ok: false, error: "Trop d'essais. Patiente quelques minutes." });
  }
  if (!verifySetupToken(tokenFrom(req))) {
    return send(res, 401, { ok: false, error: "Lien invalide. Ouvre le lien complet qui t'a été envoyé." });
  }

  if (req.method === "GET") {
    const info = await assistant.getGeminiKey();
    return send(res, 200, {
      ok: true,
      configured: !!info.key,
      source: info.source,
      store: require("./_lib/store.js").isConfigured()
    });
  }

  const body = await readBody(req);
  const key = assistant.validKeyShape(body.key);
  if (!key) {
    return send(res, 400, {
      ok: false,
      error: "Cette clé ne ressemble pas à une clé Gemini. Copie la clé entière (elle commence souvent par AIza…), sans espace."
    });
  }

  const check = await assistant.verifyKey(key);
  if (!check.ok && check.reason === "key") {
    return send(res, 400, {
      ok: false,
      error: "Google a refusé cette clé. Vérifie qu'elle est complète et active sur aistudio.google.com/apikey."
    });
  }
  if (!check.ok && check.reason === "network") {
    return send(res, 200, {
      ok: false,
      error: "Impossible de joindre Google pour le moment. Réessaie dans un instant ; rien n'a été enregistré."
    });
  }

  try {
    const saved = await assistant.saveGeminiKey(key);
    if (!saved) {
      return send(res, 503, {
        ok: false,
        error: "La base privée du site n'est pas disponible. Réessaie plus tard."
      });
    }
  } catch (e) {
    console.error("config save", e && e.message);
    return send(res, 200, { ok: false, error: "L'enregistrement a échoué. Réessaie dans un instant." });
  }

  return send(res, 200, {
    ok: true,
    configured: true,
    source: "store",
    model: check.model || "",
    verified: !!check.ok,
    note: check.note === "quota" ? "Clé enregistrée (quota momentanément atteint, elle reste valable)." : ""
  });
};
