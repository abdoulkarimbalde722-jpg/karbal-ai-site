# karbal-ai-site
Site KARBAL AI (boutique) — source du déploiement Vercel karbal-ai.vercel.app

## Stockage

- Store Vercel Blob privé `karbal-ai-store` relié au projet (`BLOB_READ_WRITE_TOKEN`) : commandes (`karbal:orders`), codes générés par /admin (`karbal:code:<hash>`, `karbal:codes`) et usage unique (`karbal:used:<hash>`). `api/_lib/store.js` accepte aussi Vercel KV / Upstash si `KV_REST_API_URL` + `KV_REST_API_TOKEN` sont définis (prioritaires).
- `GET /api/health` : état du site et du store ; `GET /api/health?selftest=1` écrit, relit et supprime une clé de test.
