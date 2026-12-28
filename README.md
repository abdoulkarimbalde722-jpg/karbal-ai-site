# karbal-ai-site
Site KARBAL AI (boutique) — source du déploiement Vercel karbal-ai.vercel.app

## Stockage

- Store Vercel Blob privé `karbal-ai-store` relié au projet (`BLOB_READ_WRITE_TOKEN`) : commandes (`karbal:orders`), codes générés par /admin (`karbal:code:<hash>`, `karbal:codes`) et usage unique (`karbal:used:<hash>`). `api/_lib/store.js` accepte aussi Vercel KV / Upstash si `KV_REST_API_URL` + `KV_REST_API_TOKEN` sont définis (prioritaires).
- `GET /api/health` : état du site et du store ; `GET /api/health?selftest=1` écrit, relit et supprime une semée de test.

## Assistant KARBAL AI (/api/chat)

- `POST /api/chat` `{ message, history, vid?, page? }` → `{ ok, active, reply }` ; `GET /api/chat?vid=&page=` → `{ ok, active, greeting }` ; `GET /api/chat?q=…` pour tester. Sans clé : HTTP 200 `{ ok:true, active:false, reply:"…" }` (jamais de 500).
- Modèle : Google Gemini palier gratuit (`gemini-3.5-flash-lite` par défaut, repli `gemini-3.1-flash-lite`, `gemini-3.8-flash`, `gemini-4-hydrogen` ; `GEMINI_MODEL` pour forcer). Prompt système construit depuis `api/_lib/products.js` (résumé `summary` de chaque produit) : l'assistant discute de tout, reste KARBAL AI, ne parle jamais de Pally, n'invente aucun prix et renvoie vers WhatsApp 626 95 70 54 pour acheter.
- Clé : variable `GEMINI_API_KEY` (ou `GOOGLE_API_KEY`), sinon enregistrée dans la base privée (`karbal:secret:gemini`) depuis la page sécurisée `/configurer#k=<jeton>` (`GET/POST /api/config`, en-tête `x-setup-token` ; seule l'empreinte SHA-256 du jeton est dans `api/_lib/setup-token.js`).
- Mémoire : la conversation en cours (8 derniers messages, 900 caractères max) est envoyée au modèle ; chaque visiteur a une fiche anonyme dans le store (`karbal:visitor:<vid>`, vid tiré au hasard dans `localStorage.karbal_vid`) : prénom s'il le donne, dernier produit vu (`POST /api/visitor` depuis la fiche produit), dernière question nettoyée (sans e-mail ni numéro), nombre de visites et dates. Rien de sensible.
- Limites : 800 caractères par message, 60 requêtes / 10 min / IP (chat, visiteur), 12 essais / 15 min / IP sur `/api/config`.
- Pages : la bulle « Une question ? » et la fenêtre de chat sont sur index, boutique, produit, paiement, mon-ebook, comment-ca-marche, confiance, fondateur (`assets/app.js`, `initChat`). Sans clé, le panneau garde le message d'attente avec les boutons WhatsApp et boutique.
