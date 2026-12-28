/* KARBAL AI — stockage des commandes, des codes générés et de l'usage unique.
   Deux back-ends possibles ; le premier configuré est utilisé :
   1) Vercel KV / Upstash Redis en API REST (KV_REST_API_URL + KV_REST_API_TOKEN,
      ou UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) ;
   2) Vercel Blob (BLOB_READ_WRITE_TOKEN, ou BLOB_STORE_ID + VERCEL_OIDC_TOKEN) :
      les commandes Redis utilisées par le site (LPUSH, LTRIM, LRANGE, SET, GET, MGET, DEL)
      sont rejouées sur des blobs privés.
   Sans aucun des deux, le site fonctionne quand même : lecture du catalogue statique,
   vérification des empreintes du fichier api/_lib/codes.js, mais les commandes ne sont pas
   enregistrées et les codes générés dans /admin doivent être ajoutés à KARBAL_CODES_EXTRA. */

const BLOB_ACCESS = "private";   // le store Blob « karbal-ai-store » est privé
const BLOB_ROOT = "karbal";      // dossier racine des clés dans le store

/* ---------- configuration ---------- */

function kvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

function blobReady() {
  if (process.env.BLOB_READ_WRITE_TOKEN) return true;
  return !!(process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN);
}

function backend() {
  if (kvConfig()) return "kv";
  if (blobReady()) return "blob";
  return "none";
}

function isConfigured() {
  return backend() !== "none";
}

/* ---------- Redis REST (Upstash / Vercel KV) ---------- */

async function kvCmd(args) {
  const c = kvConfig();
  const r = await fetch(c.url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + c.token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args)
  });
  if (!r.ok) throw new Error("STORE_HTTP_" + r.status);
  const data = await r.json();
  if (data && data.error) throw new Error(String(data.error));
  return data ? data.result : null;
}

/* ---------- Vercel Blob (mêmes commandes Redis, rejouées sur des blobs privés) ---------- */

let sdk = null;
function blobSdk() {
  if (!sdk) sdk = require("@vercel/blob");
  return sdk;
}

// clé Redis -> chemin de blob : "karbal:used:<hash>" -> "karbal/used/<hash>"
function pathOf(key) {
  return BLOB_ROOT + "/" + String(key).replace(/^karbal:/, "").replace(/:/g, "/");
}

// une liste ("karbal:orders") est un dossier ("karbal/orders/") de fichiers triés par nom
function listPrefix(key) {
  return pathOf(key).replace(/\/+$/, "") + "/";
}

async function blobPut(pathname, value, overwrite) {
  return blobSdk().put(pathname, String(value), {
    access: BLOB_ACCESS,
    addRandomSuffix: false,
    allowOverwrite: !!overwrite,
    contentType: "text/plain; charset=utf-8"
  });
}

async function blobGet(pathname) {
  const r = await blobSdk().get(pathname, { access: BLOB_ACCESS, useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  return await new Response(r.stream).text();
}

function alreadyExists(e) {
  const text = String((e && (e.name + " " + e.message)) || "");
  if (/already.?exists/i.test(text) || /blob_already_exists/i.test(text)) return true;
  if (e && (e.status === 409 || e.statusCode === 409)) return true;
  return /\b409\b/.test(text);
}

async function listItems(key) {
  const prefix = listPrefix(key);
  const blobs = [];
  let cursor;
  do {
    const page = await blobSdk().list({ prefix, limit: 500, cursor });
    for (const b of page.blobs || []) blobs.push(b);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  // le plus récent (LPUSH) a le plus petit nom -> ordre croissant = tête de liste d'abord
  blobs.sort((a, b) => (a.pathname < b.pathname ? -1 : a.pathname > b.pathname ? 1 : 0));
  return blobs;
}

async function blobCmd(args) {
  const name = String(args[0] || "").toUpperCase();
  const key = String(args[1] || "");

  if (name === "SET") {
    const value = String(args[2] == null ? "" : args[2]);
    const nx = args.slice(3).some((a) => String(a).toUpperCase() === "NX");
    if (!nx) {
      await blobPut(pathOf(key), value, true);
      return "OK";
    }
    // SET ... NX : création atomique, échoue si le blob existe déjà (usage unique d'un code)
    try {
      await blobPut(pathOf(key), value, false);
      return "OK";
    } catch (e) {
      if (alreadyExists(e)) return null;
      throw e;
    }
  }

  if (name === "GET") {
    return blobGet(pathOf(key));
  }

  if (name === "MGET") {
    return Promise.all(args.slice(1).map((k) => blobGet(pathOf(String(k)))));
  }

  if (name === "DEL") {
    const paths = [];
    for (const k of args.slice(1)) {
      paths.push(pathOf(String(k)));
      // si la clé est une liste, on supprime aussi tous ses éléments
      for (const b of await listItems(String(k))) paths.push(b.pathname);
    }
    if (paths.length) await blobSdk().del(paths);
    return paths.length;
  }

  if (name === "LPUSH") {
    const prefix = listPrefix(key);
    const values = args.slice(2);
    // chaque valeur devient un blob ; le nom est l'horodatage inversé (plus récent en premier)
    for (let i = values.length - 1; i >= 0; i--) {
      const inv = String(9999999999999 - Date.now()).padStart(13, "0");
      const suffix = Math.random().toString(36).slice(2, 8);
      await blobPut(prefix + inv + "-" + suffix + ".json", values[i], false);
    }
    return (await listItems(key)).length;
  }

  if (name === "LTRIM") {
    const start = parseInt(args[2], 10) || 0;
    const stop = parseInt(args[3], 10);
    if (start === 0 && stop >= 0) {
      const keep = stop + 1;
      const items = await listItems(key);
      if (items.length > keep) {
        await blobSdk().del(items.slice(keep).map((b) => b.pathname));
      }
    }
    return "OK";
  }

  if (name === "LRANGE") {
    const start = Math.max(0, parseInt(args[2], 10) || 0);
    const stop = parseInt(args[3], 10);
    const items = await listItems(key);
    const end = stop < 0 ? items.length : stop + 1;
    const slice = items.slice(start, end);
    const values = await Promise.all(slice.map((b) => blobGet(b.pathname)));
    return values.filter((v) => v !== null);
  }

  throw new Error("STORE_CMD_UNSUPPORTED_" + name);
}

/* ---------- interface commune ---------- */

async function cmd(args) {
  const b = backend();
  if (b === "kv") return kvCmd(args);
  if (b === "blob") return blobCmd(args);
  throw new Error("STORE_NOT_CONFIGURED");
}

module.exports = { isConfigured, backend, cmd };
