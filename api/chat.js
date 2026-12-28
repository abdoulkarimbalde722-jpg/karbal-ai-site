/* KARBAL AI — /api/chat : assistant de vente (Google Gemini, palier gratuit).
   GET  /api/chat?vid=<id>&page=<chemin>  -> { ok, active, greeting?, name? }   (état + accueil personnalisé)
   GET  /api/chat?q=<question>&vid=<id>   -> même chose qu'un POST (pratique pour tester)
   POST /api/chat  { message, history, vid?, page? }  -> { ok, active, reply, ... }
   Sans clé Gemini : réponse propre (HTTP 200, active:false, message d'attente + WhatsApp), jamais une erreur 500.
   Mémoire : la conversation en cours (history envoyé au modèle) et la fiche anonyme du visiteur (api/_lib/visitors.js). */

const assistant = require("./_lib/assistant.js");
const visitors = require("./_lib/visitors.js");

const OFF_MESSAGE = "L'assistant KARBAL AI n'est pas encore activé. Écris-nous sur WhatsApp au 626 95 70 54 : on te répond et on te guide vers le bon guide ou outil.";
const WHATSAPP = assistant.WHATSAPP_LINK;

const MAX_MESSAGE = 800;
const MAX_HISTORY_TURNS = 8;
const MAX_TURN_CHARS = 900;

// limitation : 60 requêtes par IP sur 10 minutes (mémoire de l'instance)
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
    req.on("data", (chunk) => { data += chunk; if (data.length > 40000) req.destroy(); });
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

function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const role = item.role === "assistant" || item.role === "model" ? "model" : item.role === "user" ? "user" : "";
    const text = String(item.content || item.text || "").trim();
    if (!role || !text) continue;
    out.push({ role: role, parts: [{ text: text.slice(0, MAX_TURN_CHARS) }] });
  }
  const trimmed = out.slice(-MAX_HISTORY_TURNS);
  while (trimmed.length && trimmed[0].role !== "user") trimmed.shift();
  return trimmed;
}

async function handleGet(req, res, url) {
  const active = await assistant.isActive();
  const vid = visitors.validVid(url.searchParams.get("vid"));
  const q = String(url.searchParams.get("q") || "").trim();
  if (q) {
    return handleMessage(req, res, {
      message: q,
      history: [],
      vid: vid,
      page: url.searchParams.get("page") || ""
    });
  }
  if (!active) return send(res, 200, { ok: true, active: false, whatsapp: WHATSAPP });

  let rec = null;
  if (vid) {
    try {
      rec = await visitors.touch(vid, { page: url.searchParams.get("page") || "" });
    } catch (e) {
      console.error("visitor touch", e && e.message);
    }
  }
  return send(res, 200, {
    ok: true,
    active: true,
    greeting: visitors.greeting(rec),
    name: (rec && rec.first_name) || ""
  });
}

async function handleMessage(req, res, body) {
  const message = String(body.message || "").trim();
  if (!message) return send(res, 400, { ok: false, error: "Message vide." });
  if (message.length > MAX_MESSAGE) {
    return send(res, 400, {
      ok: false,
      error: "Message trop long : " + MAX_MESSAGE + " caractères maximum. Écris ta question plus court."
    });
  }

  const keyInfo = await assistant.getGeminiKey();
  if (!keyInfo.key) {
    return send(res, 200, { ok: true, active: false, reply: OFF_MESSAGE, whatsapp: WHATSAPP });
  }

  // mémoire du visiteur (anonyme) : visite, dernier produit vu, dernière question
  const vid = visitors.validVid(body.vid);
  let rec = null;
  if (vid) {
    try {
      rec = await Promise.race([
        visitors.touch(vid, { page: body.page, question: message }),
        new Promise((resolve) => setTimeout(() => resolve(null), 600))
      ]);
    } catch (e) {
      console.error("visitor touch", e && e.message);
    }
  }

  const contents = sanitizeHistory(body.history);
  contents.push({ role: "user", parts: [{ text: message.slice(0, MAX_MESSAGE) }] });

  const payload = {
    systemInstruction: { parts: [{ text: assistant.buildSystemPrompt(rec) }] },
    contents: contents,
    generationConfig: { temperature: 0.55, topP: 0.9, maxOutputTokens: 320 }
  };

  const result = await assistant.callGemini(keyInfo.key, payload, { budgetMs: 4000 });

  if (!result.ok) {
    console.error("chat gemini", result.reason, result.status || "", result.model || "", result.error || "");
    if (result.reason === "quota") {
      return send(res, 200, {
        ok: false, active: true, reason: "quota",
        reply: "Il y a beaucoup de questions en ce moment. Réessaie dans une minute, ou écris-nous sur WhatsApp au 626 95 70 54."
      });
    }
    if (result.reason === "key") {
      return send(res, 200, {
        ok: false, active: true, reason: "key",
        reply: "L'assistant est momentanément indisponible. Écris-nous sur WhatsApp au 626 95 70 54, on te répond tout de suite."
      });
    }
    if (result.reason === "busy") {
      return send(res, 200, {
        ok: false, active: true, reason: "busy",
        reply: "Il y a beaucoup de monde sur l'assistant à cette seconde. Réessaie dans quelques secondes, ou écris-nous sur WhatsApp au 626 95 70 54."
      });
    }
    return send(res, 200, {
      ok: false, active: true, reason: result.reason || "error",
      reply: "Je n'arrive pas à répondre pour l'instant. Réessaie dans un instant, ou écris-nous sur WhatsApp au 626 95 70 54."
    });
  }

  // prénom donné par le visiteur : retiré de la réponse et gardé dans sa fiche
  const parsed = assistant.extractName(result.text, message);
  if (parsed.firstName && vid) {
    try {
      rec = await visitors.touch(vid, { firstName: parsed.firstName });
    } catch (e) {
      console.error("visitor name", e && e.message);
    }
  }

  return send(res, 200, {
    ok: true,
    active: true,
    reply: parsed.text,
    model: result.model,
    name: (rec && rec.first_name) || parsed.firstName || ""
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "POST") {
    return send(res, 405, { ok: false, error: "Méthode non autorisée." });
  }

  if (rateLimited(clientIp(req))) {
    return send(res, 429, { ok: false, error: "Trop de messages. Patiente quelques minutes avant de réessayer." });
  }

  try {
    if (req.method === "POST") {
      const body = await readBody(req);
      return await handleMessage(req, res, body);
    }
    let url;
    try {
      url = new URL(req.url || "/api/chat", "https://karbal-ai.vercel.app");
    } catch (e) {
      url = new URL("https://karbal-ai.vercel.app/api/chat");
    }
    if (req.method === "HEAD") {
      const active = await assistant.isActive();
      res.statusCode = 200;
      return res.end(JSON.stringify({ ok: true, active: active }));
    }
    return await handleGet(req, res, url);
  } catch (e) {
    console.error("chat error", e && e.message);
    return send(res, 200, {
      ok: false,
      active: true,
      reply: "Je n'arrive pas à répondre pour l'instant. Réessaie dans un instant, ou écris-nous sur WhatsApp au 626 95 70 54."
    });
  }
};
