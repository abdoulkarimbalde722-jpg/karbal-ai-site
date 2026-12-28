/* KARBAL AI — stockage optionnel (Vercel KV / Upstash Redis via API REST).
   Sans variables d'environnement KV_REST_API_URL + KV_REST_API_TOKEN (ou UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN),
   le site fonctionne quand même : lecture du catalogue statique, vérification des empreintes du fichier api/_lib/codes.js,
   mais les commandes ne sont pas enregistrées et les codes générés dans /admin doivent être ajoutés à KARBAL_CODES_EXTRA. */

function config() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

function isConfigured() {
  return !!config();
}

async function cmd(args) {
  const c = config();
  if (!c) throw new Error("STORE_NOT_CONFIGURED");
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

module.exports = { isConfigured, cmd };
