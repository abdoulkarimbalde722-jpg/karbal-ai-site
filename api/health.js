/* KARBAL AI — /api/health : état du site et de la base (aucune donnée sensible).
   GET            -> { ok, products, store }            store = "kv" | "blob" | "none"
   GET ?selftest=1 -> écrit, relit et supprime une clé de test (aucune commande, aucun code). */

const { publicCatalog } = require("./_lib/products.js");
const store = require("./_lib/store.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: "Méthode non autorisée." }));
  }

  const out = { ok: true, products: publicCatalog().length, store: store.backend() };

  let query = "";
  try { query = new URL(req.url || "/api/health", "https://karbal-ai.vercel.app").searchParams.get("selftest") || ""; } catch (e) { query = ""; }

  if (query === "1") {
    if (!store.isConfigured()) {
      out.selftest = { ok: false, error: "Base non configurée." };
    } else {
      const base = "karbal:selftest:" + Date.now();
      try {
        const value = JSON.stringify({ at: new Date().toISOString(), n: Math.random() });
        const written = await store.cmd(["SET", base, value]);
        const read = await store.cmd(["GET", base]);
        const first = await store.cmd(["SET", base + ":once", "1", "NX"]);
        const second = await store.cmd(["SET", base + ":once", "2", "NX"]);
        // liste (commandes / codes) : LPUSH, LRANGE, LTRIM puis suppression
        const listKey = base + ":list";
        await store.cmd(["LPUSH", listKey, "a"]);
        await store.cmd(["LPUSH", listKey, "b"]);
        const list1 = await store.cmd(["LRANGE", listKey, "0", "49"]);
        await store.cmd(["LTRIM", listKey, "0", "0"]);
        const list2 = await store.cmd(["LRANGE", listKey, "0", "49"]);
        await store.cmd(["DEL", base]);
        await store.cmd(["DEL", base + ":once"]);
        await store.cmd(["DEL", listKey]);
        const cleaned = await store.cmd(["GET", base]);
        const list3 = await store.cmd(["LRANGE", listKey, "0", "49"]);
        out.selftest = {
          ok: written === "OK" && read === value && first === "OK" && second === null && cleaned === null &&
              Array.isArray(list1) && list1.join(",") === "b,a" && Array.isArray(list2) && list2.join(",") === "b" &&
              Array.isArray(list3) && list3.length === 0,
          write: written === "OK",
          read: read === value,
          unique: first === "OK" && second === null,
          list: list1 && list1.join(",") === "b,a" && list2 && list2.join(",") === "b",
          cleanup: cleaned === null && list3.length === 0
        };
      } catch (e) {
        out.selftest = { ok: false, error: String((e && e.message) || e) };
      }
      if (!out.selftest.ok) out.ok = false;
    }
  }

  res.statusCode = out.ok ? 200 : 500;
  return res.end(JSON.stringify(out));
};
