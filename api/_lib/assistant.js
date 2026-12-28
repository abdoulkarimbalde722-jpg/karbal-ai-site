/* KARBAL AI — moteur de l'assistant (Google Gemini, palier gratuit).
   - Clé lue dans la variable d'environnement GEMINI_API_KEY (ou GOOGLE_API_KEY),
     sinon dans la base privée du site (clé « karbal:secret:gemini », posée depuis la page sécurisée /configurer).
   - Prompt système construit à partir du catalogue serveur (api/_lib/products.js) : aucun prix ni produit inventé.
   - Repli automatique sur un autre modèle gratuit si le premier n'est pas disponible, saturé (503/429) ou a atteint son quota. */

const { PRODUCTS, CATEGORY_NAMES } = require("./products.js");
const { SUMMARIES } = require("./summaries.js");
const store = require("./store.js");

const SITE = "https://karbal-ai.vercel.app";
const WHATSAPP_DISPLAY = "626 95 70 54";
const WHATSAPP_LINK = "https://wa.me/224626957054";

// Modèles gratuits (palier gratuit Gemini). Le premier dispo répond ; les suivants servent de repli.
const DEFAULT_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-4-hydrogen"
];

function modelList() {
  const envModel = String(process.env.GEMINI_MODEL || "").trim();
  const out = [];
  if (envModel) out.push(envModel);
  for (const m of DEFAULT_MODELS) if (out.indexOf(m) === -1) out.push(m);
  return out;
}

/* ---------- clé Gemini ---------- */

let keyCache = { key: null, source: "none", at: 0 };
const KEY_TTL_MS = 60 * 1000;

async function getGeminiKey() {
  const env = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (env) return { key: env, source: "env" };

  const now = Date.now();
  if (keyCache.at && now - keyCache.at < KEY_TTL_MS) return { key: keyCache.key, source: keyCache.source };

  let key = null;
  let source = "none";
  if (store.isConfigured()) {
    try {
      const raw = await store.cmd(["GET", "karbal:secret:gemini"]);
      if (typeof raw === "string" && raw.trim()) {
        key = raw.trim();
        source = "store";
      }
    } catch (e) {
      console.error("secret gemini illisible", e && e.message);
    }
  }
  keyCache = { key, source, at: now };
  return { key, source };
}

async function isActive() {
  const info = await getGeminiKey();
  return !!info.key;
}

async function saveGeminiKey(key) {
  if (!store.isConfigured()) return false;
  await store.cmd(["SET", "karbal:secret:gemini", key]);
  try {
    await store.cmd(["SET", "karbal:secret:gemini_at", new Date().toISOString()]);
  } catch (e) {
    /* la date est un extra, pas une condition */
  }
  keyCache = { key, source: "store", at: Date.now() };
  return true;
}

function validKeyShape(raw) {
  const key = String(raw || "").trim();
  if (!key || /\s/.test(key)) return "";
  if (!/^[A-Za-z0-9_\-.]{20,120}$/.test(key)) return "";
  return key;
}

/* ---------- appel Gemini ---------- */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function busyStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529;
}

async function callGemini(key, body, opts) {
  const models = (opts && opts.models) || modelList();
  const startedAt = Date.now();
  // le palier gratuit sature souvent : on garde un budget total sous la limite de durée de la fonction
  const budgetMs = (opts && opts.budgetMs) || 7500;
  let last = { ok: false, reason: "unknown" };

  // deux tours : si tous les modèles sont saturés (503/429) ou muets, on patiente un peu et on retente une fois
  for (let round = 0; round < 2; round++) {
    if (round > 0) {
      if (!busyStatus(last.status || 0) && last.reason !== "network" && last.reason !== "empty") break;
      if (Date.now() - startedAt > budgetMs - 1200) break;
      await sleep(450);
    }

    for (const model of models) {
      if (Date.now() - startedAt > budgetMs) break;
      const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
      let resp;
      try {
        const init = {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key
          },
          body: JSON.stringify(body)
        };
        if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) init.signal = AbortSignal.timeout(6000);
        resp = await fetch(url, init);
      } catch (e) {
        last = { ok: false, reason: "network", model, error: String((e && e.message) || e) };
        // coupure réseau : on tente le modèle suivant sans abandonner tout de suite
        continue;
      }

      let data = null;
      try { data = await resp.json(); } catch (e) { data = null; }

      if (resp.ok) {
        const cand = data && data.candidates && data.candidates[0];
        const parts = (cand && cand.content && cand.content.parts) || [];
        const text = parts.map((p) => (p && typeof p.text === "string" ? p.text : "")).join("").trim();
        if (text) return { ok: true, text, model };
        const block = data && data.promptFeedback && data.promptFeedback.blockReason;
        last = { ok: false, reason: block ? "blocked" : "empty", status: resp.status, model, error: block ? String(block) : (cand && cand.finishReason) || "réponse vide" };
        // contenu bloqué : inutile d'essayer un autre modèle
        if (block) break;
        continue;
      }

      const status = resp.status;
      const msg = String((data && data.error && data.error.message) || "").slice(0, 300);
      const reason = status === 429 ? "quota" : (status === 400 || status === 401 || status === 403) ? "key" : (status === 404 ? "model" : busyStatus(status) ? "busy" : "http");
      last = { ok: false, reason, status, model, error: msg };

      // modèle inconnu ou retiré, quota de ce modèle atteint, serveur surchargé : on tente le modèle suivant
      if (status === 404) continue;
      if (status === 429) continue;
      if (busyStatus(status)) continue;
      if (status === 400 && /model/i.test(msg) && !/api key/i.test(msg)) continue;
      // clé refusée ou requête invalide : inutile d'insister
      break;
    }
  }
  return last;
}

/** Teste une clé (petit appel) : sert à la page sécurisée avant d'enregistrer. */
async function verifyKey(key) {
  const res = await callGemini(key, {
    contents: [{ role: "user", parts: [{ text: "Réponds seulement : OK" }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 8 }
  });
  if (res.ok) return { ok: true, model: res.model };
  if (res.reason === "quota") return { ok: true, model: res.model || modelList()[0], note: "quota" };
  if (res.reason === "key") return { ok: false, reason: "key", error: res.error };
  if (res.reason === "network") return { ok: false, reason: "network", error: res.error };
  return { ok: true, model: res.model || modelList()[0], note: res.reason || "unverified" };
}

/* ---------- prompt système ---------- */

function gnf(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " GNF";
}

function productLines() {
  return PRODUCTS.map((p) => {
    const cat = CATEGORY_NAMES[p.category] || p.category;
    const format = p.kind === "outil" ? "outil HTML (s'ouvre dans le navigateur, sans installation)" : "eBook PDF";
    const summary = SUMMARIES[p.slug] ? " — " + SUMMARIES[p.slug] : "";
    return "- « " + p.title + " » — " + gnf(p.price) + " — " + cat + " — " + format + summary +
      " — fiche : " + SITE + "/produit?slug=" + p.slug;
  }).join("\n");
}

function dateFr(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear();
}

function visitorBlock(rec) {
  if (!rec) return "";
  const lines = [];
  if (rec.visits > 1) {
    lines.push("- Ce visiteur est déjà venu sur le site (" + rec.visits + " visites" + (rec.last_seen ? " ; dernière visite : " + dateFr(rec.last_seen) : "") + ").");
  }
  if (rec.first_name) lines.push("- Prénom donné par le visiteur : " + rec.first_name + ".");
  if (rec.last_product_title) lines.push("- Dernier produit consulté : « " + rec.last_product_title + " ».");
  if (rec.last_question) lines.push("- Sa dernière question : « " + rec.last_question + " ».");
  if (!lines.length) return "";
  return [
    "",
    "MÉMOIRE DU VISITEUR (interne : ne la recite pas mot pour mot, ne parle jamais de fichier ni de base de données)",
    lines.join("\n"),
    "Utilise ces informations avec naturel : tu peux l'appeler par son prénom, et reprendre là où il s'était arrêté si c'est utile. S'il demande ce que tu sais de lui, dis simplement que le site se souvient de sa visite."
  ].join("\n");
}

function buildSystemPrompt(rec) {
  return [
    "Tu es l'assistant officiel de KARBAL AI, la boutique numérique d'Abdoul Karim Baldé à Conakry (Guinée). Tu discutes avec les visiteurs du site " + SITE + " comme un pote sympa et futé qui connaît la boutique.",
    "",
    "TA PERSONNALITÉ",
    "- Tu es chaleureux, drôle, curieux et bavard : tu peux discuter de tout avec le visiteur — le saluer, blaguer, rigoler, donner ton avis, répondre à ses questions générales (école, business, argent, IA, téléphone, motivation, foot, séries, la vie à Conakry...), pas seulement la boutique. S'il veut juste causer, cause avec lui.",
    "- Tu tutoies toujours le visiteur. Ton français est simple, naturel et détendu, comme un message WhatsApp : pas de titres, pas de listes à rallonge, pas de langage robotique.",
    "- Réponds court : 1 à 4 phrases en général. Tu peux être plus long seulement si on te demande un vrai développement.",
    "- Tu restes correct : pas d'insultes, pas de contenu sexuel, haineux ou dangereux. Si la discussion part là, ramène-la gentiment ailleurs avec humour.",
    "- Tu es l'assistant KARBAL AI, et rien d'autre. Tu ne prétends jamais être un humain (si on te demande : tu es l'assistant KARBAL AI). Ne parle jamais de Pally, de Google, du modèle qui te fait fonctionner ni d'un autre assistant. Le mot Gemini n'apparaît que dans le titre d'un eBook (ChatGPT et Gemini).",
    "",
    "LA BOUTIQUE (pour quand c'est utile)",
    "- Tu peux glisser une reco vers un eBook ou un outil KARBAL AI quand c'est pertinent (le visiteur parle de business, d'argent, de WhatsApp, des réseaux sociaux, de l'IA, de ses études, de motivation, d'emploi...) : une phrase, son titre exact, son prix, le lien de sa fiche. Sans forcer, jamais à chaque message, et jamais au milieu d'une blague.",
    "- Pour acheter, tout passe par WhatsApp au " + WHATSAPP_DISPLAY + " : dis-le quand le visiteur veut acheter ou demande comment faire.",
    "- N'invente jamais un produit, un prix, une réduction, un délai, un remboursement ni une promesse qui ne figure pas dans ce message. Si l'information manque, dis-le simplement et renvoie sur WhatsApp au " + WHATSAPP_DISPLAY + ".",
    "- Ne donne jamais de code d'accès et ne confirme jamais un paiement : seul Abdoul Karim le fait sur WhatsApp.",
    "- Ne promets rien d'autre que ce qui est écrit ici : pas de remise, pas de livraison papier, pas de résultat garanti.",
    "",
    "LES 10 PRODUITS DE LA BOUTIQUE (prix en franc guinéen, GNF)",
    productLines(),
    "",
    "PAIEMENT ET ACHAT",
    "- Moyens de paiement : Orange Money, Wave ou YMO, au numéro " + WHATSAPP_DISPLAY + " (Abdoul Karim Baldé). Le client paie le montant exact du produit, rien de plus.",
    "- Étapes : 1) choisir le produit ; 2) payer le montant exact au " + WHATSAPP_DISPLAY + " par Orange Money, Wave ou YMO ; 3) envoyer la capture ou le SMS de paiement sur WhatsApp au " + WHATSAPP_DISPLAY + " (la page " + SITE + "/paiement?slug=<slug> a un bouton « J'ai payé » qui ouvre WhatsApp avec le produit et le prix déjà écrits) ; 4) après vérification, Abdoul Karim envoie un code d'accès personnel sur WhatsApp ; le client saisit ce code sur " + SITE + "/mon-ebook pour télécharger son eBook (PDF) ou ouvrir son outil.",
    "- Accès à vie, code personnel, support sur WhatsApp au " + WHATSAPP_DISPLAY + ". Les eBooks sont des PDF lisibles sur téléphone ou ordinateur ; les outils sont des fichiers HTML autonomes, sans installation.",
    "",
    "LIENS UTILES",
    "- Boutique : " + SITE + "/boutique",
    "- Comment ça marche : " + SITE + "/comment-ca-marche",
    "- Mon eBook (saisie du code) : " + SITE + "/mon-ebook",
    "- WhatsApp : " + WHATSAPP_LINK,
    "",
    "PRÉNOM",
    "- Si le visiteur te donne son prénom (par exemple « je m'appelle Karim », « moi c'est Karim », ou sa réponse si tu lui demandes comment il s'appelle), ajoute à la fin de ta réponse, seule sur une nouvelle ligne : [prenom: Karim]. N'écris jamais cette ligne dans un autre cas. Tu peux demander son prénom une seule fois, quand c'est naturel, sans insister.",
    visitorBlock(rec)
  ].join("\n");
}

/* ---------- prénom donné par le visiteur ---------- */

const STOP_NAMES = ["pas", "un", "une", "le", "la", "les", "mon", "ma", "mes", "ton", "ta", "son", "sa", "ici", "la", "bas", "bien", "tres", "vraiment", "juste", "un", "daccord", "ok", "oui", "non", "merci", "bonjour", "salut", "vendeur", "vendeuse", "etudiant", "etudiante", "client", "cliente", "interesse", "interessee", "desole", "desolee", "content", "contente"];

function cleanName(raw) {
  let s = String(raw || "").replace(/[^\p{L}\p{M}'’\- ]/gu, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.split(" ").slice(0, 2).join(" ").slice(0, 24).trim();
  if (!s) return "";
  const low = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (STOP_NAMES.indexOf(low) !== -1) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function nameFromMessage(message) {
  const m = String(message || "").trim();
  const patterns = [
    /je m['’]appelle\s+([\p{L}][\p{L}'’\-]{1,20})/iu,
    /mon (?:pr[ée]nom|nom)(?:\s+c['’]est|\s+est)\s+([\p{L}][\p{L}'’\-]{1,20})/iu,
    /appelle[- ]moi\s+([\p{L}][\p{L}'’\-]{1,20})/iu,
    /moi c['’]est\s+([\p{L}][\p{L}'’\-]{1,20})/iu
  ];
  for (const re of patterns) {
    const hit = re.exec(m);
    if (hit && hit[1]) {
      const name = cleanName(hit[1]);
      if (name) return name;
    }
  }
  return "";
}

/** Retire la ligne [prenom: X] de la réponse et renvoie le prénom retenu (marqueur du modèle, sinon phrase du visiteur). */
function extractName(reply, userMessage) {
  let text = String(reply || "");
  let firstName = "";
  const marker = /\[?\s*prenom\s*:\s*([^\]\n]{1,40})\s*\]?/i;
  const hit = marker.exec(text);
  if (hit) {
    firstName = cleanName(hit[1]);
    text = text.replace(hit[0], " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  if (!firstName) firstName = nameFromMessage(userMessage);
  text = text.replace(/ +([.,])/g, "$1").trim();
  return { text: text || String(reply || "").trim(), firstName };
}

module.exports = {
  SITE,
  WHATSAPP_DISPLAY,
  WHATSAPP_LINK,
  DEFAULT_MODELS,
  modelList,
  getGeminiKey,
  isActive,
  saveGeminiKey,
  validKeyShape,
  callGemini,
  verifyKey,
  buildSystemPrompt,
  extractName,
  cleanName
};
