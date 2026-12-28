/* KARBAL AI — scripts du site (navigation, catalogue, animation, paiement, deverrouillage) */
(function () {
  "use strict";

  var DATA = window.KARBAL || {};
  var PRODUCTS = DATA.products || [];
  var CATS = DATA.categories || [];
  var REDUCE = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // ---------- petites fonctions utilitaires ----------

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function price(n) {
    var s = String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return s + " GNF";
  }

  function param(name) {
    try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; }
  }

  function catName(slug) {
    var c = CATS.filter(function (x) { return x.slug === slug; })[0];
    return c ? c.name : slug;
  }
  function bySlug(slug) {
    return PRODUCTS.filter(function (p) { return p.slug === slug; })[0] || null;
  }

  function waLink(text) {
    return "https://wa.me/" + DATA.whatsapp + (text ? "?text=" + encodeURIComponent(text) : "");
  }

  function mediaUrl(path) {
    if (!path) return "";
    if (/^https?:\/\//i.test(path)) return path;
    return (DATA.mediaBase || "") + path;
  }

  var ARROW = '<span class="arr" aria-hidden="true">→</span>';

  function coverHTML(p, extraClass) {
    var alt = "Couverture : " + p.title;
    var cls = "cover-tile" + (extraClass ? " " + extraClass : "");
    if (p.cover) {
      return '<span class="' + cls + '"><img src="' + esc(p.cover) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async" width="700" height="1000"></span>';
    }
    return '<span class="' + cls + ' cover-tile--fallback" role="img" aria-label="' + esc(alt) + '">' +
      '<span class="fb-brand">KARBAL AI</span>' +
      '<span class="fb-title">' + esc(p.title) + '</span>' +
      '<span class="fb-foot">' + esc(catName(p.category)) + '</span>' +
      '</span>';
  }

  function productCard(p) {
    var href = "produit.html?slug=" + encodeURIComponent(p.slug);
    return '<article class="card reveal">' +
      '<div class="card-inner">' +
        '<a class="card-cover" href="' + href + '" aria-label="' + esc(p.title) + '">' + coverHTML(p) + '</a>' +
        '<div class="card-body">' +
          '<span class="cat">' + esc(catName(p.category)) + '</span>' +
          '<h3><a href="' + href + '">' + esc(p.title) + '</a></h3>' +
          '<span class="price">' + price(p.price) + '</span>' +
          '<a class="card-link" href="' + href + '">Voir la fiche ' + ARROW + '</a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function guaranteesHTML() {
    return '<ul class="guarantees"><li>Code personnel</li><li>Accès à vie</li><li>Support WhatsApp</li></ul>';
  }

  // ---------- en-tête, défilement, révélation, compteurs ----------

  function initHeader() {
    var header = $(".site-header");
    var toggle = $(".menu-toggle");
    if (header && toggle) {
      toggle.addEventListener("click", function () {
        var open = header.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
      });
      $$(".nav a", header).forEach(function (a) {
        a.addEventListener("click", function () {
          header.classList.remove("open");
          toggle.setAttribute("aria-expanded", "false");
        });
      });
    }
    var page = document.body.getAttribute("data-page");
    $$(".nav a[data-nav]").forEach(function (a) {
      if (page && a.getAttribute("data-nav") === page) a.setAttribute("aria-current", "page");
    });
    if (header) {
      var onScroll = function () { header.classList.toggle("scrolled", window.scrollY > 8); };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
  }

  function initReveal() {
    var items = $$(".reveal:not([data-rv])");
    if (!items.length) return;
    if (REDUCE || !("IntersectionObserver" in window)) {
      items.forEach(function (el) { el.classList.add("in"); el.setAttribute("data-rv", "1"); });
      return;
    }
    // décalage progressif entre voisins d'un même conteneur
    var groups = [];
    items.forEach(function (el) {
      var parent = el.parentElement;
      var g = groups.filter(function (x) { return x.parent === parent; })[0];
      if (!g) { g = { parent: parent, n: 0 }; groups.push(g); }
      var delay = Math.min(g.n, 6) * 70;
      el.style.setProperty("--d", delay + "ms");
      g.n++;
      el.setAttribute("data-rv", "1");
    });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
    items.forEach(function (el) { io.observe(el); });
  }

  function initCounters() {
    var nums = $$("[data-count]");
    if (!nums.length) return;
    var animate = function (el) {
      var target = Number(el.getAttribute("data-count")) || 0;
      var suffix = el.getAttribute("data-suffix") || "";
      if (REDUCE || target <= 0) { el.textContent = target + suffix; return; }
      var start = null;
      var dur = 1100;
      function step(ts) {
        if (!start) start = ts;
        var k = Math.min(1, (ts - start) / dur);
        var eased = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(target * eased) + suffix;
        if (k < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    };
    if (!("IntersectionObserver" in window)) { nums.forEach(animate); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { animate(e.target); io.unobserve(e.target); }
      });
    }, { threshold: 0.4 });
    nums.forEach(function (el) { io.observe(el); });
  }

  // ---------- bulle assistant (emplacement prêt, réponses réelles branchées plus tard) ----------

  function initChat() {
    var toggle = $("#chatToggle");
    var panel = $("#chatPanel");
    var close = $("#chatClose");
    if (!toggle || !panel) return;
    function setOpen(open) {
      panel.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        var first = panel.querySelector("a, button");
        if (first) first.focus();
      }
    }
    toggle.addEventListener("click", function () { setOpen(panel.hidden); });
    if (close) close.addEventListener("click", function () { setOpen(false); toggle.focus(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) setOpen(false); });
    document.addEventListener("click", function (e) {
      if (panel.hidden) return;
      if (!e.target.closest("#chatPanel") && !e.target.closest("#chatToggle")) setOpen(false);
    });
  }

  // ---------- visionneuse de photos du fondateur ----------

  function initLightbox() {
    var triggers = $$("[data-lightbox]");
    if (!triggers.length) return;
    var box = document.createElement("div");
    box.className = "lightbox";
    box.hidden = true;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.innerHTML = '<button class="lightbox-close" type="button" aria-label="Fermer la photo">×</button><div><img alt="" src=""><p></p></div>';
    document.body.appendChild(box);
    var img = $("img", box);
    var cap = $("p", box);
    function open(src, caption, alt) { img.src = src; img.alt = alt || caption || ""; cap.textContent = caption || ""; box.hidden = false; $(".lightbox-close", box).focus(); }
    function close() { box.hidden = true; }
    triggers.forEach(function (b) {
      b.addEventListener("click", function () {
        var inner = $("img", b);
        open(b.getAttribute("data-lightbox"), b.getAttribute("data-caption") || "", inner ? inner.alt : "");
      });
    });
    $(".lightbox-close", box).addEventListener("click", close);
    box.addEventListener("click", function (e) { if (e.target === box) close(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !box.hidden) close(); });
  }

  // ---------- accueil ----------

  function initHome() {
    var feat = $("#featured");
    if (feat) {
      var best = PRODUCTS.filter(function (p) { return p.bestseller; })[0] || PRODUCTS[0];
      if (best) {
        var first = (best.description || "").split("\n\n")[0];
        feat.innerHTML =
          '<div class="feature">' +
            '<div class="feature-media reveal">' + coverHTML(best) + '</div>' +
            '<div class="feature-info reveal">' +
              '<span class="badge">Meilleure vente</span>' +
              '<h3>' + esc(best.title) + '</h3>' +
              '<p class="lede">' + esc(first) + '</p>' +
              '<div class="price-row"><span class="price-big">' + price(best.price) + '</span><span class="price-note">Paiement Orange Money, Wave ou YMO</span></div>' +
              '<div class="actions">' +
                '<a class="btn" href="paiement.html?slug=' + encodeURIComponent(best.slug) + '">Commander ' + ARROW + '</a>' +
                '<a class="btn btn--line" href="produit.html?slug=' + encodeURIComponent(best.slug) + '">Voir la fiche</a>' +
              '</div>' +
              guaranteesHTML() +
            '</div>' +
          '</div>';
        feat.removeAttribute("aria-busy");
        feat.classList.add("is-ready");
      }
    }

    var news = $("#newGrid");
    if (news) {
      var bestSlug = (PRODUCTS.filter(function (x) { return x.bestseller; })[0] || {}).slug;
      var list = PRODUCTS.filter(function (p) { return p.slug !== bestSlug; }).slice(0, 4);
      news.innerHTML = list.map(productCard).join("");
      news.removeAttribute("aria-busy");
    }

    var cats = $("#catList");
    if (cats) {
      cats.innerHTML = CATS.map(function (c) {
        var count = PRODUCTS.filter(function (p) { return p.category === c.slug; }).length;
        return '<a class="cat-item reveal" href="boutique.html?cat=' + encodeURIComponent(c.slug) + '">' +
          '<strong>' + esc(c.name) + '</strong>' +
          '<span class="count">' + count + (count > 1 ? " produits" : " produit") + '</span></a>';
      }).join("");
      cats.removeAttribute("aria-busy");
    }

    var homeVid = $("#homeVideo");
    if (homeVid) {
      if (DATA.videos && DATA.videos[""]) {
        homeVid.innerHTML = '<div class="video-frame reveal"><video controls playsinline preload="metadata" poster="' +
          esc(DATA.founderPhoto) + '"><source src="' + esc(mediaUrl(DATA.videos[""])) + '" type="video/mp4"></video></div>';
      }
      homeVid.removeAttribute("aria-busy");
    }
  }

  // ---------- boutique ----------

  function initBoutique() {
    var grid = $("#shopGrid");
    if (!grid) return;
    var search = $("#shopSearch");
    var chips = $("#shopChips");
    var count = $("#resultCount");
    var empty = $("#shopEmpty");
    var state = { q: param("q") || "", cat: param("cat") || "" };

    chips.innerHTML = '<button class="chip" type="button" data-cat="" aria-pressed="' + (state.cat === "" ? "true" : "false") + '">Tout</button>' +
      CATS.map(function (c) {
        return '<button class="chip" type="button" data-cat="' + esc(c.slug) + '" aria-pressed="' + (state.cat === c.slug ? "true" : "false") + '">' + esc(c.name) + '</button>';
      }).join("");
    if (search) search.value = state.q;

    function normalize(s) {
      return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    function render() {
      var q = normalize(state.q).trim();
      var list = PRODUCTS.filter(function (p) {
        if (state.cat && p.category !== state.cat) return false;
        if (!q) return true;
        return normalize(p.title + " " + p.description + " " + catName(p.category)).indexOf(q) !== -1;
      });
      grid.innerHTML = list.map(productCard).join("");
      grid.removeAttribute("aria-busy");
      if (empty) empty.hidden = list.length > 0;
      if (count) count.textContent = list.length + (list.length > 1 ? " produits" : " produit") + (state.cat ? " · " + catName(state.cat) : "") + (q ? " · « " + state.q + " »" : "");
      try {
        var params = new URLSearchParams();
        if (state.q) params.set("q", state.q);
        if (state.cat) params.set("cat", state.cat);
        var qs = params.toString();
        history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
      } catch (e) {}
      initReveal();
    }

    if (search) {
      var t;
      search.addEventListener("input", function () {
        clearTimeout(t);
        state.q = search.value;
        t = setTimeout(render, 120);
      });
    }
    chips.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      state.cat = btn.getAttribute("data-cat") || "";
      $$(".chip", chips).forEach(function (c) { c.setAttribute("aria-pressed", c === btn ? "true" : "false"); });
      render();
    });
    render();
  }

  // ---------- fiche produit ----------

  function initProduit() {
    var root = $("#product");
    if (!root) return;
    var p = bySlug(param("slug"));
    var crumbs = $("#crumbs");
    if (!p) {
      root.innerHTML = '<div class="empty"><h1 class="h2">Produit introuvable</h1><p>Ce produit n\'existe pas ou plus. <a class="text-link" href="boutique.html">Retour à la boutique</a>.</p></div>';
      if (crumbs) crumbs.innerHTML = '<a href="index.html">Accueil</a><span class="sep">/</span><a href="boutique.html">Boutique</a>';
      return;
    }
    document.title = p.title + " — KARBAL AI";
    if (crumbs) {
      crumbs.innerHTML = '<a href="index.html">Accueil</a><span class="sep">/</span>' +
        '<a href="boutique.html">Boutique</a><span class="sep">/</span>' +
        '<a href="boutique.html?cat=' + encodeURIComponent(p.category) + '">' + esc(catName(p.category)) + '</a><span class="sep">/</span>' +
        '<span aria-current="page">' + esc(p.title) + '</span>';
    }

    root.innerHTML =
      '<div class="product-media reveal">' + coverHTML(p) + '</div>' +
      '<div class="product-info reveal">' +
        '<span class="cat">' + esc(catName(p.category)) + '</span>' +
        '<h1>' + esc(p.title) + '</h1>' +
        '<div class="price-big">' + price(p.price) + '</div>' +
        '<div class="price-note">Paiement Orange Money, Wave ou YMO · code d\'accès envoyé sur WhatsApp</div>' +
        '<div class="desc">' + (p.description || "").split("\n\n").map(function (par) { return "<p>" + esc(par) + "</p>"; }).join("") + '</div>' +
        '<div class="actions">' +
          '<a class="btn" href="paiement.html?slug=' + encodeURIComponent(p.slug) + '">Commander ' + ARROW + '</a>' +
          '<a class="btn btn--line" id="shareWhatsApp" target="_blank" rel="noopener" href="#">Partager sur WhatsApp</a>' +
          '<a class="btn btn--ghost" target="_blank" rel="noopener" href="' + esc(waLink("Bonjour KARBAL AI, je voudrais des informations sur « " + p.title + " » (" + price(p.price) + ").")) + '">Écrire sur WhatsApp</a>' +
        '</div>' +
        guaranteesHTML() +
        '<ul class="specs">' +
          '<li><b>Format :</b> ' + (p.kind === "outil" ? "outil HTML autonome — s\'ouvre dans le navigateur, sans installation" : "eBook PDF — se lit sur téléphone ou ordinateur") + '</li>' +
          '<li><b>Accès :</b> code personnel à saisir sur « Mon eBook », envoyé sur WhatsApp après vérification du paiement</li>' +
          '<li><b>Paiement :</b> Orange Money ' + esc(DATA.orangeMoney) + ', Wave ou YMO</li>' +
          '<li><b>Support :</b> WhatsApp ' + esc(DATA.orangeMoney) + '</li>' +
        '</ul>' +
      '</div>';

    var share = $("#shareWhatsApp");
    if (share) {
      var link = location.href.split("#")[0];
      share.href = "https://wa.me/?text=" + encodeURIComponent("« " + p.title + " » — " + price(p.price) + " sur KARBAL AI : " + link);
    }

    var sticky = $("#stickyBuy");
    if (sticky) {
      sticky.innerHTML =
        '<div class="sb-meta"><div class="sb-price">' + price(p.price) + '</div><div class="sb-title">' + esc(p.title) + '</div></div>' +
        '<a class="btn" href="paiement.html?slug=' + encodeURIComponent(p.slug) + '">Commander</a>';
      sticky.hidden = false;
    }

    var vid = $("#productVideo");
    var vurl = DATA.videos && DATA.videos[p.category];
    if (vid && vurl) {
      vid.innerHTML =
        '<div class="wrap"><div class="section-head"><div><p class="eyebrow">Vidéo</p><h2 class="h2">' + esc(catName(p.category)) + ', en vidéo</h2></div></div>' +
        '<div class="video-frame reveal"><video controls playsinline preload="metadata"><source src="' + esc(mediaUrl(vurl)) + '" type="video/mp4"></video></div></div>';
    }
  }

  // ---------- paiement ----------

  function initPaiement() {
    var root = $("#pay");
    if (!root) return;
    var p = bySlug(param("slug"));
    if (!p) {
      root.innerHTML = '<div class="empty"><h1 class="h2">Produit introuvable</h1><p>Choisis un produit dans la <a class="text-link" href="boutique.html">boutique</a>.</p></div>';
      return;
    }
    document.title = "Paiement — " + p.title + " — KARBAL AI";

    var methods = [
      { id: "orange", name: "Orange Money", number: DATA.orangeMoney, detail: "Envoie le montant au " + DATA.orangeMoney + " (Abdoul Karim Baldé)." },
      { id: "wave", name: "Wave", number: DATA.wave, detail: "Envoie le montant au " + DATA.wave + "." },
      { id: "ymo", name: "YMO", number: DATA.ymo, detail: "Envoie le montant au " + DATA.ymo + "." }
    ];
    var state = { method: "orange" };

    root.innerHTML =
      '<aside class="pay-summary reveal">' +
        '<div class="row">' + coverHTML(p) + '<div><h2>' + esc(p.title) + '</h2><span class="cat" style="font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--gold);font-weight:700">' + esc(catName(p.category)) + '</span></div></div>' +
        '<div class="amount"><span class="label">À régler</span><span class="value">' + price(p.price) + '</span></div>' +
        '<p class="note">Après paiement et vérification, ton code d\'accès personnel arrive sur WhatsApp.</p>' +
        '<ul class="guarantees"><li>Code personnel</li><li>Accès à vie</li><li>Support WhatsApp</li></ul>' +
      '</aside>' +
      '<div class="pay-main reveal">' +
        '<p class="eyebrow">Étape 1</p>' +
        '<h1 class="h2" style="margin-bottom:14px">Choisis ton moyen de paiement</h1>' +
        '<div class="pay-options" role="radiogroup" aria-label="Moyen de paiement">' +
          methods.map(function (m) {
            var num = '<span class="num">' + esc(m.number) + '</span><br><button class="copy-btn" type="button" data-copy="' + esc(m.number) + '">Copier le numéro</button>';
            return '<div class="pay-option" role="radio" tabindex="0" data-method="' + m.id + '" aria-checked="' + (m.id === state.method ? "true" : "false") + '">' +
              '<span class="radio" aria-hidden="true"></span>' +
              '<span><strong>' + esc(m.name) + '</strong><small>' + esc(m.detail) + '</small></span>' +
              '<span style="text-align:right">' + num + '</span>' +
            '</div>';
          }).join("") +
        '</div>' +
        '<p class="eyebrow">Étape 2</p>' +
        '<h2 class="h3" style="margin-bottom:14px">Paie exactement <span class="gold">' + price(p.price) + '</span></h2>' +
        '<ol class="pay-steps">' +
          '<li><span>Coche <b>« Envoyer de l\'argent »</b> dans ton application ou compose le code USSD de ton opérateur.</span></li>' +
          '<li><span>Envoie <b>' + price(p.price) + '</b> au compte indiqué pour le moyen choisi.</span></li>' +
          '<li><span>Garde la <b>capture ou le SMS de confirmation</b> : tu l\'enverras sur WhatsApp.</span></li>' +
        '</ol>' +
        '<p class="eyebrow">Étape 3</p>' +
        '<h2 class="h3" style="margin-bottom:14px">Préviens-nous sur WhatsApp</h2>' +
        '<div class="pay-cta">' +
          '<a class="btn btn--block" id="paidBtn" target="_blank" rel="noopener" href="#">J\'ai payé — envoyer ma preuve sur WhatsApp</a>' +
          '<a class="btn btn--line btn--block" target="_blank" rel="noopener" href="' + esc(waLink("Bonjour KARBAL AI, j'ai une question sur le paiement de « " + p.title + " ».")) + '">Poser une question sur WhatsApp</a>' +
        '</div>' +
        '<p class="note">Le bouton « J\'ai payé » ouvre WhatsApp avec le produit et le prix déjà écrits. Tu n\'as plus qu\'à joindre ta capture de paiement.</p>' +
      '</div>';

    function refreshBtn() {
      var m = methods.filter(function (x) { return x.id === state.method; })[0];
      var text = "Bonjour KARBAL AI, je viens de payer « " + p.title + " » — " + price(p.price) + " via " + m.name +
        ". Voici ma preuve de paiement. Merci de m'envoyer mon code d'accès.";
      var btn = $("#paidBtn");
      if (btn) btn.href = waLink(text);
    }
    refreshBtn();

    var paidBtn = $("#paidBtn");
    if (paidBtn) {
      paidBtn.addEventListener("click", function () {
        try {
          var payload = JSON.stringify({ slug: p.slug, method: state.method });
          if (navigator.sendBeacon) {
            navigator.sendBeacon("/api/order", new Blob([payload], { type: "application/json" }));
          } else {
            fetch("/api/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(function () {});
          }
        } catch (e) {}
      });
    }

    root.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var opt = e.target.closest(".pay-option");
      if (opt) { e.preventDefault(); opt.click(); }
    });

    root.addEventListener("click", function (e) {
      var copy = e.target.closest(".copy-btn");
      if (copy) {
        e.stopPropagation();
        var val = copy.getAttribute("data-copy");
        var done = function () { copy.textContent = "Copié ✓"; setTimeout(function () { copy.textContent = "Copier le numéro"; }, 1800); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(val).then(done, function () {});
        } else {
          var ta = document.createElement("textarea");
          ta.value = val; document.body.appendChild(ta); ta.select();
          try { document.execCommand("copy"); done(); } catch (err) {}
          document.body.removeChild(ta);
        }
        return;
      }
      var opt = e.target.closest(".pay-option");
      if (opt) {
        state.method = opt.getAttribute("data-method");
        $$(".pay-option", root).forEach(function (o) { o.setAttribute("aria-checked", o === opt ? "true" : "false"); });
        refreshBtn();
      }
    });
  }

  // ---------- mon eBook ----------

  function formatCode(raw) {
    var clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.indexOf("KBL") === 0) clean = clean.slice(3);
    clean = clean.slice(0, 12);
    var parts = clean.match(/.{1,4}/g) || [];
    return (clean ? "KBL-" : "") + parts.join("-");
  }

  function initEbook() {
    var form = $("#codeForm");
    if (!form) return;
    var input = $("#codeInput");
    var msg = $("#codeMsg");
    var btn = $("#codeBtn");
    var result = $("#unlockResult");

    input.addEventListener("input", function () {
      var pos = input.selectionStart;
      var before = input.value.slice(0, pos).replace(/[^A-Za-z0-9]/g, "").length;
      input.value = formatCode(input.value);
      var count = 0, idx = 0;
      for (; idx < input.value.length && count < before; idx++) {
        if (/[A-Za-z0-9]/.test(input.value[idx])) count++;
      }
      try { input.setSelectionRange(idx, idx); } catch (e) {}
    });

    function show(text, cls) {
      msg.textContent = text;
      msg.className = "code-msg" + (cls ? " " + cls : "");
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var code = input.value.trim();
      var clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^KBL/, "");
      if (clean.length !== 12) {
        show("Le code comporte 12 caractères, au format KBL-XXXX-XXXX-XXXX.", "err");
        input.focus();
        return;
      }
      btn.disabled = true;
      var label = btn.textContent;
      btn.textContent = "Vérification…";
      show("", "");

      fetch("/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code }),
        cache: "no-store"
      })
        .then(function (r) {
          return r.json().catch(function () { return { ok: false, error: "Réponse illisible." }; }).then(function (j) {
            return { status: r.status, body: j };
          });
        })
        .then(function (res) {
          var b = res.body || {};
          if (res.status === 200 && b.ok) {
            input.disabled = true;
            btn.textContent = "Code validé ✓";
            btn.disabled = true;
            var isOutil = b.kind === "outil" || /\.html(\?|$)/i.test(b.url || "");
            var actionLabel = isOutil ? "Ouvrir mon outil" : "Télécharger mon eBook";
            result.hidden = false;
            result.innerHTML =
              '<h2>' + esc(b.title || "Ton accès est prêt") + '</h2>' +
              '<p>' + (isOutil ? "Ton outil s'ouvre dans un nouvel onglet." : "Le téléchargement démarre tout de suite.") + '</p>' +
              '<a class="btn" id="unlockLink" target="_blank" rel="noopener" href="' + esc(b.url) + '">' + actionLabel + '</a>';
            result.scrollIntoView({ behavior: "smooth", block: "center" });
            var link = $("#unlockLink");
            if (!isOutil) { link.setAttribute("download", ""); link.click(); }
            return;
          }
          if (res.status === 410) {
            show("Ce code d'accès a déjà été utilisé.", "err");
          } else if (res.status === 409) {
            show(b.error || "Le fichier de ce produit n'est pas encore disponible. Écris-nous sur WhatsApp.", "err");
          } else if (res.status === 429) {
            show("Trop de tentatives. Patiente quelques minutes avant de réessayer.", "err");
          } else if (res.status === 404) {
            show("Code invalide. Vérifie le code d'accès reçu sur WhatsApp.", "err");
          } else {
            show(b.error || "Vérification impossible. Réessaie dans un instant.", "err");
          }
          btn.disabled = false;
          btn.textContent = label;
        })
        .catch(function () {
          show("Vérification impossible. Vérifie ta connexion et réessaie.", "err");
          btn.disabled = false;
          btn.textContent = label;
        });
    });
  }

  // ---------- admin ----------

  function initAdmin() {
    var loginForm = $("#adminLogin");
    if (!loginForm) return;
    var panel = $("#adminApp");
    var token = sessionStorage.getItem("karbal_admin") || "";

    function api(action, payload) {
      return fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify(Object.assign({ action: action }, payload || {})),
        cache: "no-store"
      }).then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); });
    }

    function showApp() {
      loginForm.hidden = true;
      panel.hidden = false;
      load();
    }

    function load() {
      api("overview").then(function (res) {
        if (res.status !== 200) { logout(); return; }
        var b = res.body || {};
        var statusEl = $("#adminStatus");
        statusEl.innerHTML =
          '<p><span class="pill ' + (b.store === "ok" ? "ok" : "err") + '">' + (b.store === "ok" ? "Base connectée (commandes et codes enregistrés)" : "Base non configurée") + '</span></p>' +
          (b.store === "ok" ? "" : '<p class="note">Sans base, les commandes ne sont pas enregistrées et un code généré ne peut pas être ajouté automatiquement. Ajoute une base KV (variables KV_REST_API_URL et KV_REST_API_TOKEN) pour activer ces fonctions.</p>');

        var orders = b.orders || [];
        $("#ordersTable").innerHTML = orders.length
          ? '<table class="table"><thead><tr><th>Date</th><th>Produit</th><th>Montant</th><th>Client</th><th>Moyen</th><th>Statut</th></tr></thead><tbody>' +
            orders.map(function (o) {
              return '<tr><td>' + esc(o.created_at || "") + '</td><td>' + esc(o.title || "") + '</td><td>' + esc(price(o.price)) + '</td><td>' + esc(o.name || "") + '<br><span class="mono">' + esc(o.phone || "") + '</span></td><td>' + esc(o.method || "") + '</td><td><span class="pill">' + esc(o.status || "en attente") + '</span></td></tr>';
            }).join("") + '</tbody></table>'
          : '<p class="empty">Aucune commande enregistrée pour le moment.</p>';

        var codes = b.codes || [];
        $("#codesTable").innerHTML = codes.length
          ? '<table class="table"><thead><tr><th>Code</th><th>Produit</th><th>Utilisé</th><th>Créé</th></tr></thead><tbody>' +
            codes.map(function (c) {
              return '<tr><td class="mono">' + esc(c.code || "") + '</td><td>' + esc(c.product || "") + '</td><td>' + (c.used ? '<span class="pill">oui</span>' : '<span class="pill ok">non</span>') + '</td><td>' + esc(c.created_at || "") + '</td></tr>';
            }).join("") + '</tbody></table>'
          : '<p class="empty">Aucun code généré depuis ce site.</p>';
      });
    }

    function logout() {
      token = "";
      sessionStorage.removeItem("karbal_admin");
      panel.hidden = true;
      loginForm.hidden = false;
      loginForm.querySelector("#adminMsg").textContent = "Session expirée, reconnecte-toi.";
    }

    loginForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var pw = loginForm.querySelector("input").value;
      var msg = loginForm.querySelector("#adminMsg");
      msg.textContent = "";
      token = "";
      fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", password: pw }),
        cache: "no-store"
      }).then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (res) {
          if (res.status === 200 && res.body && res.body.token) {
            token = res.body.token;
            sessionStorage.setItem("karbal_admin", token);
            loginForm.querySelector("input").value = "";
            showApp();
          } else if (res.status === 503) {
            msg.textContent = "Admin non configuré : ajoute ADMIN_PASSWORD dans les variables d'environnement du projet.";
          } else {
            msg.textContent = "Mot de passe incorrect.";
          }
        })
        .catch(function () { msg.textContent = "Connexion impossible pour le moment."; });
    });

    var genForm = $("#genForm");
    if (genForm) {
      var genSelect = $("#genSelect");
      if (genSelect) {
        genSelect.innerHTML = PRODUCTS.map(function (p) {
          return '<option value="' + esc(p.slug) + '">' + esc(p.title) + ' — ' + price(p.price) + '</option>';
        }).join("");
      }
      genForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var slug = genForm.querySelector("select").value;
        api("generate_code", { slug: slug }).then(function (res) {
          var box = $("#genResult");
          if (res.status === 200 && res.body && res.body.code) {
            box.innerHTML = '<p><strong>Code :</strong> <span class="mono">' + esc(res.body.code) + '</span></p>' +
              (res.body.saved ? '<p class="note">Enregistré dans la base : il fonctionne tout de suite sur « Mon eBook ».</p>'
                : '<p class="note">Base non configurée : ce code n\'est pas encore actif. Ajoute cette ligne dans la variable d\'environnement KARBAL_CODES_EXTRA puis redéploie :<br><span class="mono">' + esc(res.body.env_line || "") + '</span></p>');
          } else {
            box.innerHTML = '<p class="code-msg err">' + esc((res.body && res.body.error) || "Génération impossible.") + '</p>';
          }
        });
      });
    }

    if (token) showApp();
    var logoutBtn = $("#adminLogout");
    if (logoutBtn) logoutBtn.addEventListener("click", logout);
  }

  // ---------- démarrage ----------

  function initFooterYear() {
    $$("[data-year]").forEach(function (el) { el.textContent = "2026"; });
  }

  // ---------- lien Admin discret : visible seulement sur l'appareil du propriétaire ----------

  var ADMIN_KEY = "karbal_admin_link";

  function initAdminLink() {
    try {
      if (param("admin") === "1" || location.hash === "#admin") {
        localStorage.setItem(ADMIN_KEY, "1");
      } else if (param("admin") === "0") {
        localStorage.removeItem(ADMIN_KEY);
      }
      if (localStorage.getItem(ADMIN_KEY) !== "1") return;
      if (document.body.getAttribute("data-page") === "admin") return;
      var legal = $(".site-footer .legal");
      if (!legal || legal.querySelector(".admin-link")) return;
      var link = document.createElement("a");
      link.href = "/admin";
      link.textContent = "Admin";
      link.className = "admin-link";
      link.setAttribute("rel", "nofollow");
      legal.appendChild(link);
    } catch (err) {}
  }

  document.addEventListener("DOMContentLoaded", function () {
    initHeader();
    initFooterYear();
    initAdminLink();
    initChat();
    initLightbox();
    var page = document.body.getAttribute("data-page");
    if (page === "home") initHome();
    if (page === "boutique") initBoutique();
    if (page === "produit") initProduit();
    if (page === "paiement") initPaiement();
    if (page === "ebook") initEbook();
    if (page === "admin") initAdmin();
    initReveal();
    initCounters();
  });
})();
