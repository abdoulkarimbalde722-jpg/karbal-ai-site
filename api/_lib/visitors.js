/* KARBAL AI — mémoire des visiteurs (anonyme, stockée dans la base privée du site).
   Rien de sensible : un identifiant anonyme tiré au hasard sur l'appareil du visiteur (localStorage « karbal_vid »),
   le prénom s'il le donne, le dernier produit consulté, sa dernière question (nettoyée des e-mails et numéros),
   le nombre de visites et les dates. Pas de téléphone, pas d'e-mail, pas d'adresse. */

const store = require("./store.js");
const { getProduct } = require("./products.js");

const VID_RE = /^v[a-z0-9]{10,32}$/;
const VISIT_GAP_MS = 30 * 60 * 1000; // deux passages à moins de 30 min = même visite
const QUESTION_MAX = 140;

function validVid(raw) {
  const v = String(raw || "").trim().toLowerCase();
  return VID_RE.test(v) ? v : "";
}

function cleanQuestion(raw) {
  let s = String(raw || "").replace(/\s+/g, " ").trim();
  s = s.replace(/https?:\/\/\S+/gi, " ");
  s = s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, " ");        // e-mails
  s = s.replace(/\+?\d[\d\s.\-()]{5,}\d/g, " ");          // téléphones, longs numéros, codes
  s = s.replace(/\s+/g, " ").trim();
  if (s.length > QUESTION_MAX) s = s.slice(0, QUESTION_MAX - 1).trim() + "…";
  return s;
}

function cleanName(raw) {
  let s = String(raw || "").replace(/[^\p{L}\p{M}'’\- ]/gu, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.split(" ").slice(0, 2).join(" ").slice(0, 24).trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function slugFromPage(page) {
  const s = String(page || "");
  const m = /[?&]slug=([a-z0-9-]{3,90})/i.exec(s);
  if (!m) return "";
  const p = getProduct(m[1].toLowerCase());
  return p ? p.slug : "";
}

function totalVisits(rec) {
  return (rec && rec.visits) || 0;
}

async function readVisitor(vid) {
  const id = validVid(vid);
  if (!id || !store.isConfigured()) return null;
  try {
    const raw = await store.cmd(["GET", "karbal:visitor:" + id]);
    if (!raw || typeof raw !== "string") return null;
    const rec = JSON.parse(raw);
    if (!rec || typeof rec !== "object" || rec.id !== id) return null;
    return rec;
  } catch (e) {
    return null;
  }
}

async function saveVisitor(rec) {
  if (!rec || !rec.id) return false;
  if (!store.isConfigured()) return false;
  try {
    await store.cmd(["SET", "karbal:visitor:" + rec.id, JSON.stringify(rec)]);
    return true;
  } catch (e) {
    console.error("visitor save", e && e.message);
    return false;
  }
}

/** Lit la fiche du visiteur, la met à jour (visite, produit, question, prénom) et l'enregistre. */
async function touch(vid, opts) {
  const id = validVid(vid);
  if (!id) return null;
  const o = opts || {};
  const now = Date.now();
  const rec = (await readVisitor(id)) || { id: id, visits: 0 };
  if (!rec.first_seen) rec.first_seen = new Date(now).toISOString();
  const last = rec.last_seen ? Date.parse(rec.last_seen) : 0;
  if (!rec.visits || !last || now - last > VISIT_GAP_MS) rec.visits = totalVisits(rec) + 1;
  rec.last_seen = new Date(now).toISOString();

  const slug = o.slug ? slugFromPage("?slug=" + o.slug) : slugFromPage(o.page);
  if (slug) {
    const p = getProduct(slug);
    if (p) {
      rec.last_product = p.slug;
      rec.last_product_title = p.title;
    }
  }
  if (o.question) {
    const q = cleanQuestion(o.question);
    if (q) rec.last_question = q;
  }
  if (o.firstName) {
    const n = cleanName(o.firstName);
    if (n) rec.first_name = n;
  }

  await saveVisitor(rec);
  return rec;
}

function greeting(rec) {
  if (!rec) return "Bonjour 👋 Une question sur un eBook ou un outil KARBAL AI ?";
  if (rec.first_name) {
    return "Content de te revoir, " + rec.first_name + " 👋 Une question sur un eBook ou un outil KARBAL AI ?";
  }
  if (rec.last_product_title && totalVisits(rec) > 1) {
    return "Re-bonjour 👋 Tu regardais « " + rec.last_product_title + " » la dernière fois — une question ?";
  }
  return "Bonjour 👋 Une question sur un eBook ou un outil KARBAL AI ?";
}

module.exports = {
  validVid,
  cleanQuestion,
  cleanName,
  slugFromPage,
  readVisitor,
  saveVisitor,
  touch,
  greeting
};
