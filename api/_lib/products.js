/* KARBAL AI — catalogue côté serveur (avec les liens de fichiers, jamais envoyés au navigateur sans code valide) */

const MEDIA_BASE = "https://karbal-ai-8l.app.pally.site";

// clé produit (utilisée dans les empreintes) -> slug du produit
const KEY_TO_SLUG = {
  e1: "lancer-son-business-en-guinee-avec-son-telephone",
  e2: "vendre-sur-whatsapp-le-guide-complet",
  e3: "l-ia-pour-debutants-chatgpt-et-gemini-au-quotidien",
  e4: "gagner-de-l-argent-en-ligne-depuis-la-guinee",
  e5: "tiktok-et-reseaux-sociaux-capter-et-vendre",
  e6: "developpement-personnel-discipline-et-confiance",
  e7: "formations-professionnelles-les-competences-qui-payent",
  e8: "utiliser-l-ia-au-quotidien-prompts-prets-a-l-emploi",
  e9: "outils-pratiques-karbal-ai",
  pk: "pack-outils-vendeurs-karbal"
};

const CATEGORY_NAMES = {
  "entrepreneuriat-business": "Entrepreneuriat et business",
  "marketing-digital": "Marketing digital",
  "intelligence-artificielle": "Intelligence artificielle",
  "gagner-de-largent-en-ligne": "Gagner de l'argent en ligne",
  "tiktok-reseaux-sociaux": "TikTok et réseaux sociaux",
  "developpement-personnel": "Développement personnel",
  "formations-professionnelles": "Formations professionnelles",
  "outils": "Outils pratiques"
};

const VIDEOS = {
  "entrepreneuriat-business": "/media/57e32df8f099117db222098d098d109b/karbal-video-1-business.mp4",
  "marketing-digital": "/media/8e5a4db7cb63872131396c7a51a8474d/karbal-video-2-marketing.mp4",
  "intelligence-artificielle": "/media/ec77583c2dd4c3d8fca28c17ed43a869/karbal-video-3-ia.mp4",
  "gagner-de-largent-en-ligne": "/media/5fb2ac24f8868d69ba60be44fd629cf8/karbal-video-4-argent-ligne.mp4",
  "tiktok-reseaux-sociaux": "/media/b562637e4111e18aead81228fcc916eb/karbal-video-5-tiktok.mp4",
  "developpement-personnel": "/media/2615960df565ada9395acb6cfac081d8/karbal-video-6-devperso.mp4",
  "formations-professionnelles": "/media/8e3b30b175ab06f24e6991f59fd4268e/karbal-video-7-formation.mp4"
};

const PRODUCTS = [
  {
    slug: "lancer-son-business-en-guinee-avec-son-telephone",
    title: "Lancer son business en Guinée avec son téléphone",
    price: 120000,
    category: "entrepreneuriat-business",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/26ae3a4092468a8127b6c6810e12a2bf/01-lancer-son-business-en-guinee.pdf"
  },
  {
    slug: "vendre-sur-whatsapp-le-guide-complet",
    title: "Vendre sur WhatsApp : le guide complet",
    price: 120000,
    category: "marketing-digital",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/8257160e6f7f30af95d8a319c63ce5ff/02-vendre-sur-whatsapp.pdf"
  },
  {
    slug: "l-ia-pour-debutants-chatgpt-et-gemini-au-quotidien",
    title: "L'IA pour débutants : ChatGPT et Gemini au quotidien",
    price: 120000,
    category: "intelligence-artificielle",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/a73ea36b6c6e2a1e49e61b6588c8f9e6/03-ia-pour-debutants.pdf"
  },
  {
    slug: "gagner-de-l-argent-en-ligne-depuis-la-guinee",
    title: "Gagner de l'argent en ligne depuis la Guinée",
    price: 120000,
    category: "gagner-de-largent-en-ligne",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/9388e08c88a09797853004600ab7d6d8/04-gagner-de-l-argent-en-ligne.pdf"
  },
  {
    slug: "tiktok-et-reseaux-sociaux-capter-et-vendre",
    title: "TikTok et réseaux sociaux : capter et vendre",
    price: 120000,
    category: "tiktok-reseaux-sociaux",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/057fc392b139df517d91eb4fa8648cb4/05-tiktok-reseaux-sociaux.pdf"
  },
  {
    slug: "developpement-personnel-discipline-et-confiance",
    title: "Développement personnel : discipline et confiance",
    price: 120000,
    category: "developpement-personnel",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/0e1b090d7b31dbb0d26a1e6a05c7e52d/06-developpement-personnel.pdf"
  },
  {
    slug: "formations-professionnelles-les-competences-qui-payent",
    title: "Formations professionnelles : les compétences qui payent",
    price: 120000,
    category: "formations-professionnelles",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/030811efe57de7f5ad625917881ba94f/07-formations-professionnelles.pdf"
  },
  {
    slug: "utiliser-l-ia-au-quotidien-prompts-prets-a-l-emploi",
    title: "Utiliser l'IA au quotidien : prompts prêts à l'emploi",
    price: 120000,
    category: "intelligence-artificielle",
    kind: "ebook",
    file: "https://karbal-ai-8l.app.pally.site/media/a16cbbd5ee0f186c18455f7ab6af3ffb/09-utiliser-l-ia-au-quotidien-prompts-prets-a-l-.pdf"
  },
  {
    slug: "outils-pratiques-karbal-ai",
    title: "Outils pratiques KARBAL AI",
    price: 250000,
    category: "outils",
    kind: "outil",
    file: "/media/f9b14837300c01898529d0c5c7662fed/pack-outils-pratiques-karbal-ai.html"
  },
  {
    slug: "pack-outils-vendeurs-karbal",
    title: "Pack Outils Vendeurs KARBAL",
    price: 200000,
    category: "outils",
    kind: "outil",
    file: "/media/7a105cc8ece7bbc2829d48df954510e8/pack-outils-vendeurs-karbal.html"
  }
];

function mediaUrl(path) {
  if (!path) return "";
  return /^https?:\/\//i.test(path) ? path : MEDIA_BASE + path;
}

function getProduct(slug) {
  return PRODUCTS.find((p) => p.slug === slug) || null;
}

function getProductByKey(key) {
  const slug = KEY_TO_SLUG[key] || (getProduct(key) ? key : null);
  return slug ? getProduct(slug) : null;
}

function publicCatalog() {
  return PRODUCTS.map((p) => ({
    slug: p.slug,
    title: p.title,
    price: p.price,
    category: p.category,
    categoryName: CATEGORY_NAMES[p.category] || p.category,
    kind: p.kind
  }));
}

module.exports = {
  MEDIA_BASE,
  KEY_TO_SLUG,
  CATEGORY_NAMES,
  VIDEOS,
  PRODUCTS,
  mediaUrl,
  getProduct,
  getProductByKey,
  publicCatalog
};
