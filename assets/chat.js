/* KARBAL AI — assistant de vente : bulle « Une question ? » et fenêtre de chat.
   Chargé par assets/catalog.js sur les pages qui ont la bulle (#chat).
   - GET  /api/chat?vid=&page=              : assistant actif ou non + accueil personnalisé
   - POST /api/chat {message,history,vid,page} : réponse de l'assistant KARBAL AI
   - localStorage.karbal_vid : identifiant anonyme du visiteur (mémoire du site, rien de sensible)
   - sessionStorage.karbal_chat_v1 : conversation en cours (même onglet, d'une page à l'autre) */
(function () {
  "use strict";

  var VISITOR_KEY = "karbal_vid";
  var CHAT_KEY = "karbal_chat_v1";
  var DEFAULT_ICON = "/img/c5ac84d52c3181601984cee4b6566913.jpg";
  var QUICK = [
    "Quel eBook pour vendre sur WhatsApp ?",
    "Comment payer ?",
    "Quel est le prix des outils ?"
  ];

  function $(sel, root) { return (root || document).querySelector(sel); }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function ensureStyles() {
    try {
      if (document.getElementById("karbal-chat-css")) return;
      var tag = document.getElementById("karbal-chat-js");
      var src = tag ? tag.getAttribute("src") : "assets/chat.js";
      var link = document.createElement("link");
      link.id = "karbal-chat-css";
      link.rel = "stylesheet";
      link.href = String(src).replace(/chat\.js(\?.*)?$/, "chat.css");
      document.head.appendChild(link);
    } catch (e) {}
  }

  function getVisitorId(make) {
    try {
      var id = localStorage.getItem(VISITOR_KEY) || "";
      if (/^v[a-z0-9]{10,32}$/.test(id)) return id;
      if (!make) return "";
      var rnd = "";
      try {
        var arr = new Uint8Array(12);
        (window.crypto || window.msCrypto).getRandomValues(arr);
        for (var i = 0; i < arr.length; i++) rnd += ("0" + arr[i].toString(16)).slice(-2);
      } catch (e) {
        rnd = "";
        for (var j = 0; j < 24; j++) rnd += Math.floor(Math.random() * 16).toString(16);
      }
      id = "v" + rnd;
      localStorage.setItem(VISITOR_KEY, id);
      return id;
    } catch (e) { return ""; }
  }

  function pageContext() {
    return (location.pathname || "/") + (location.search || "");
  }

  // dernier produit consulté (fiche produit) : noté pour que l'assistant le reconnaisse à son retour
  function trackProductView() {
    try {
      if (!document.body || document.body.getAttribute("data-page") !== "produit") return;
      var slug = "";
      try { slug = new URLSearchParams(location.search).get("slug") || ""; } catch (e) {}
      if (!/^[a-z0-9-]{3,90}$/i.test(slug)) return;
      var vid = getVisitorId(true);
      if (!vid) return;
      var payload = JSON.stringify({ vid: vid, slug: slug });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/visitor", new Blob([payload], { type: "application/json" }));
      } else {
        fetch("/api/visitor", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(function () {});
      }
    } catch (e) {}
  }

  function build(root) {
    var oldToggle = $("#chatToggle");
    var oldIcon = oldToggle ? oldToggle.querySelector("img") : null;
    var iconSrc = (oldIcon && oldIcon.getAttribute("src")) || DEFAULT_ICON;

    root.innerHTML =
      '<button class="chat__toggle" id="chatToggle" type="button" aria-expanded="false" aria-controls="chatPanel" aria-label="Ouvrir l\'assistant KARBAL AI">' +
        '<img src="' + esc(iconSrc) + '" alt="" width="40" height="40">' +
        '<span class="chat__badge">Une question ?</span>' +
      '</button>' +
      '<section class="chat__panel" id="chatPanel" role="dialog" aria-modal="true" aria-label="Assistant KARBAL AI" hidden>' +
        '<header class="chat__head">' +
          '<img src="' + esc(iconSrc) + '" alt="" width="32" height="32">' +
          '<b>Assistant KARBAL AI</b>' +
          '<button class="chat__close" id="chatClose" type="button" aria-label="Fermer l\'assistant et revenir au site">' +
            '<span class="chat__close-icon" aria-hidden="true">×</span>' +
            '<span class="chat__close-text">Fermer</span>' +
          '</button>' +
        '</header>' +
        '<div class="chat__log" id="chatLog" role="log" aria-live="polite" aria-relevant="additions text">' +
          '<div class="chat__row chat__row--bot"><p class="chat__msg chat__msg--bot">Bonjour 👋 L\'assistant KARBAL AI n\'est pas encore disponible. En attendant, écris-nous sur WhatsApp : on te répond et on te guide vers le bon guide ou outil.</p></div>' +
        '</div>' +
        '<div class="chat__cta" id="chatFallback">' +
          '<a class="btn btn--sm btn--block" href="https://wa.me/224626957054?text=Bonjour%20KARBAL%20AI%2C%20j%27ai%20une%20question." target="_blank" rel="noopener">Écrire sur WhatsApp</a>' +
          '<a class="btn btn--line btn--sm btn--block" href="boutique.html">Voir la boutique</a>' +
        '</div>' +
        '<form class="chat__form" id="chatForm" autocomplete="off" hidden>' +
          '<label class="chat__label" for="chatInput">Ton message</label>' +
          '<div class="chat__field">' +
            '<input class="chat__input" id="chatInput" name="message" type="text" maxlength="500" placeholder="Écris ta question…" enterkeyhint="send" autocomplete="off">' +
            '<button class="chat__send" id="chatSend" type="submit" aria-label="Envoyer le message">' +
              '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15"/><path d="M13 6l6 6-6 6"/></svg>' +
            '</button>' +
          '</div>' +
        '</form>' +
        '<div class="chat__foot" id="chatFoot">Assistant en préparation</div>' +
      '</section>';

    var toggle = $("#chatToggle");
    var panel = $("#chatPanel");
    var close = $("#chatClose");
    var log = $("#chatLog");
    var form = $("#chatForm");
    var input = $("#chatInput");
    var send = $("#chatSend");
    var fallback = $("#chatFallback");
    var foot = $("#chatFoot");
    if (!toggle || !panel) return;

    var state = { active: null, checked: false, busy: false, history: [], greeted: false };

    function scrollLog() { if (log) log.scrollTop = log.scrollHeight; }

    function linkify(text) {
      var frag = document.createDocumentFragment();
      var re = /(https?:\/\/(?:karbal-ai\.vercel\.app|wa\.me)[^\s<>"')]+)/g;
      var last = 0, m;
      while ((m = re.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var a = document.createElement("a");
        a.href = m[0];
        a.textContent = m[0].replace(/^https?:\/\//, "");
        a.target = "_blank";
        a.rel = "noopener";
        a.className = "chat__link";
        frag.appendChild(a);
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      return frag;
    }

    function addRow(who, text) {
      var row = document.createElement("div");
      row.className = "chat__row chat__row--" + who;
      var bubble = document.createElement("p");
      bubble.className = "chat__msg chat__msg--" + (who === "user" ? "user" : "bot");
      if (who === "user") bubble.textContent = text;
      else bubble.appendChild(linkify(String(text || "")));
      row.appendChild(bubble);
      log.appendChild(row);
      scrollLog();
      return row;
    }

    function addTyping() {
      var row = document.createElement("div");
      row.className = "chat__row chat__row--bot";
      row.setAttribute("aria-label", "L'assistant écrit");
      row.innerHTML = '<span class="chat__typing" aria-hidden="true"><span></span><span></span><span></span></span>';
      log.appendChild(row);
      scrollLog();
      return row;
    }

    function addChips() {
      if (!log || log.querySelector(".chat__chips")) return;
      var box = document.createElement("div");
      box.className = "chat__chips";
      QUICK.forEach(function (q) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "chat__chip";
        b.textContent = q;
        b.addEventListener("click", function () { sendMessage(q); });
        box.appendChild(b);
      });
      log.appendChild(box);
      scrollLog();
    }

    function loadHistory() {
      try {
        var raw = sessionStorage.getItem(CHAT_KEY);
        if (!raw) return [];
        var arr = JSON.parse(raw);
        if (!Array.isArray(arr)) return [];
        return arr.filter(function (m) {
          return m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim();
        }).slice(-10);
      } catch (e) { return []; }
    }

    function saveHistory() {
      try { sessionStorage.setItem(CHAT_KEY, JSON.stringify(state.history.slice(-10))); } catch (e) {}
    }

    function showOff() {
      state.active = false;
      if (form) form.hidden = true;
      if (fallback) fallback.hidden = false;
      if (foot) foot.textContent = "Assistant en préparation";
    }

    function showOn(greeting) {
      state.active = true;
      if (form) form.hidden = false;
      if (fallback) fallback.hidden = true;
      if (foot) foot.textContent = "Réponses automatiques KARBAL AI · ce que tu écris reste sur ce site";
      if (!state.greeted) {
        state.greeted = true;
        log.innerHTML = "";
        var saved = loadHistory();
        if (saved.length) {
          saved.forEach(function (m) { addRow(m.role === "user" ? "user" : "bot", m.content); });
          state.history = saved;
        } else {
          addRow("bot", greeting || "Bonjour 👋 Une question sur un eBook ou un outil KARBAL AI ?");
          addChips();
        }
        if (!panel.hidden && input) input.focus();
      }
    }

    function checkStatus() {
      var vid = getVisitorId(true);
      var url = "/api/chat?vid=" + encodeURIComponent(vid) + "&page=" + encodeURIComponent(pageContext());
      fetch(url, { cache: "no-store" })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (b) {
          state.checked = true;
          if (b && b.active) showOn(b.greeting);
          else showOff();
        })
        .catch(function () {
          state.checked = true;
          showOff();
        });
    }

    function sendMessage(raw) {
      var text = String(raw == null ? (input ? input.value : "") : raw).trim();
      if (!text || state.busy || state.active !== true) return;
      if (text.length > 500) text = text.slice(0, 500);
      state.busy = true;
      if (send) send.disabled = true;
      if (input) input.value = "";
      var chips = log.querySelector(".chat__chips");
      if (chips) chips.parentNode.removeChild(chips);
      addRow("user", text);
      var typing = addTyping();
      var vid = getVisitorId(true);
      fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history: state.history.slice(-8), vid: vid, page: pageContext() }),
        cache: "no-store"
      })
        .then(function (r) {
          return r.json().catch(function () { return { ok: false, error: "Réponse illisible." }; })
            .then(function (j) { return { status: r.status, body: j }; });
        })
        .then(function (res) {
          if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
          var b = res.body || {};
          if (b.reply) {
            addRow("bot", b.reply);
            // un message d'attente ou d'erreur n'entre pas dans la conversation gardée
            if (b.ok !== false) {
              state.history.push({ role: "user", content: text });
              state.history.push({ role: "assistant", content: b.reply });
              state.history = state.history.slice(-10);
              saveHistory();
            }
            if (b.active === false) showOff();
          } else {
            addRow("bot", b.error || "Je n'arrive pas à répondre pour l'instant. Écris-nous sur WhatsApp au 626 95 70 54.");
          }
        })
        .catch(function () {
          if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
          addRow("bot", "Connexion impossible pour l'instant. Vérifie ta connexion et réessaie, ou écris-nous sur WhatsApp au 626 95 70 54.");
        })
        .then(function () {
          state.busy = false;
          if (send) send.disabled = false;
          if (input && state.active) input.focus();
        });
    }

    function setOpen(open) {
      panel.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      root.classList.toggle("chat--open", open);
      document.documentElement.classList.toggle("chat-open", open);
      if (document.body) document.body.classList.toggle("chat-open", open);
      if (open) {
        if (!state.checked || state.active === false) checkStatus();
        if (state.active === true && input) {
          input.focus();
        } else {
          var first = panel.querySelector("a, button");
          if (first) first.focus();
        }
      } else {
        toggle.focus();
      }
    }

    toggle.addEventListener("click", function () { setOpen(panel.hidden); });
    if (close) close.addEventListener("click", function () { setOpen(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) setOpen(false); });
    document.addEventListener("click", function (e) {
      if (panel.hidden) return;
      if (!e.target.closest("#chatPanel") && !e.target.closest("#chatToggle")) setOpen(false);
    });
    if (form) {
      form.addEventListener("submit", function (e) { e.preventDefault(); sendMessage(input.value); });
    }
  }

  function start() {
    var root = document.getElementById("chat");
    if (!root || root.getAttribute("data-chat-ready") === "1") return;
    root.setAttribute("data-chat-ready", "1");
    ensureStyles();
    build(root);
    trackProductView();
  }

  // attend que app.js ait fini son initialisation (DOMContentLoaded), puis prend la main sur la bulle
  function schedule() { setTimeout(start, 0); }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule);
  } else {
    schedule();
  }
})();
