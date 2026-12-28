/* KARBAL AI — /api/products : catalogue public (sans liens de fichiers). */

const { publicCatalog } = require("./_lib/products.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: "Méthode non autorisée." }));
  }
  res.statusCode = 200;
  return res.end(JSON.stringify({ ok: true, currency: "GNF", products: publicCatalog() }));
};
