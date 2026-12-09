/* Photo galleries: reads the files made by tools/build_gallery.py.
     gallery/                       list of galleries     (galleries.json)
     gallery/<slug>/                one gallery           (photos.json)
     gallery/<slug>/?c=parade#p=ID  opens a collection, and a photo
   Photos are shown from Google's image servers at the size each screen needs;
   the full-size original is only fetched by the Download button. */
(function () {
  "use strict";

  var B = document.body.dataset;
  var ROOT = B.root || "../";
  var SITE = B.site || "Magazines";
  var app = document.getElementById("app");

  /* ---------- small helpers ---------- */
  function h(tag, props) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "html") n.innerHTML = v;          // only used with the icons below
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else if (k === "style") n.style.cssText = v;
      else n.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) add(n, arguments[i]);
    return n;
  }
  function add(n, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(n, x); });
    else n.append(c);
  }
  var ICON = {
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.3s-7.5-4.6-9.3-9.2C1.4 7.7 3.6 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.6 3.2 4.3 6.6-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M8.6 10.7l6.8-3.9m-6.8 6.5 6.8 3.9"/><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M2 5h7a3 3 0 013 3v12a2 2 0 00-2-2H2zM22 5h-7a3 3 0 00-3 3v12a2 2 0 012-2h8z"/></svg>',
    camera: '<svg viewBox="0 0 24 24"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/></svg>'
  };
  function icon(name) { return h("span", { class: "ico", html: ICON[name] }); }
  function slugify(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }
  function baseName(s) { return String(s || "").replace(/\.[a-z0-9]{2,5}$/i, ""); }
  var MONTHS = "January February March April May June July August September October November December".split(" ");
  function niceDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? (+m[3]) + " " + MONTHS[m[2] - 1] + " " + m[1] : "";
  }
  var store = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };

  var toastTimer;
  function toast(text) {
    var t = document.querySelector(".toast");
    if (!t) { t = h("div", { class: "toast", role: "status" }); document.body.append(t); }
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function copy(text, done) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
      .then(function () { toast(done); })
      .catch(function () { window.prompt("Copy this:", text); });
  }
  function share(title, url) {
    if (navigator.share) {
      navigator.share({ title: title, url: url }).catch(function (e) { if (!e || e.name !== "AbortError") copy(url, "Link copied"); });
    } else copy(url, "Link copied");
  }

  /* ---------- image addresses ---------- */
  // Google serves a resized copy of each Drive photo. Two address styles work for public
  // files; if the first fails, the second is used, and remembered for the rest of the page.
  var prefer = 0;
  function sources(id, size) {
    var all = ["https://lh3.googleusercontent.com/d/" + id + "=s" + size,
               "https://drive.google.com/thumbnail?id=" + id + "&sz=s" + size];
    return prefer ? [all[1], all[0]] : all;
  }
  function setSrc(img, id, size, onFail) {
    var list = sources(id, size), i = 0, first = prefer;
    img.onerror = function () {
      if (++i < list.length) { img.src = list[i]; return; }
      img.onerror = null;
      var box = img.closest && img.closest(".tile, .card-cover, .cover");
      if (onFail) onFail(); else if (box) box.classList.add("broken");
    };
    img.onload = function () { img.classList.add("loaded"); if (i > 0) prefer = 1 - first; };
    img.src = list[0];
  }
  function sizeFor(px) {
    var want = px * Math.min(window.devicePixelRatio || 1, 2), s = [400, 600, 800, 1000, 1200, 1600, 2000, 2400];
    for (var i = 0; i < s.length; i++) if (s[i] >= want) return s[i];
    return 2400;
  }
  function downloadUrl(p) { return "https://drive.google.com/uc?export=download&id=" + p.id; }
  function folderUrl(id) { return "https://drive.google.com/drive/folders/" + id; }

  /* ---------- page parts ---------- */
  function topBar(active) {
    return h("header", { class: "lib-top" },
      h("a", { class: "brand", href: ROOT },
        h("img", { src: ROOT + "assets/logo.svg", alt: "", class: "logo" }),
        h("span", { class: "brand-text" },
          h("span", { class: "brand-title", text: SITE }),
          h("span", { class: "brand-sub", text: B.church || "" }))),
      h("nav", { class: "site-nav", "aria-label": "Sections" },
        h("a", { href: ROOT, class: active === "mag" ? "on" : null }, icon("book"), "Magazines"),
        h("a", { href: ROOT + "gallery/", class: active === "gal" ? "on" : null, "aria-current": active === "gal" ? "page" : null }, icon("camera"), "Photo Gallery")));
  }
  function footer() {
    return h("footer", { class: "lib-foot" },
      h("div", { class: "tribar" }, h("i"), h("i"), h("i")),
      h("p", {}, h("a", { href: ROOT + "gallery/", text: "All galleries" }), " · ", h("a", { href: ROOT, text: "Magazines" })),
      h("p", { class: "fine", text: "Photos are for personal use. Please ask before using them elsewhere." }));
  }
  function fail(title, text) {
    app.replaceChildren(topBar("gal"), h("div", { class: "msg" }, h("h1", { text: title }), h("p", { text: text }),
      h("p", {}, h("a", { class: "btn", href: ROOT + "gallery/", text: "All galleries" }))), footer());
  }
  function load(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }

  /* =====================================================================
     LIST OF GALLERIES
     ===================================================================== */
  function renderList(list) {
    var group = "All";
    var groups = ["All"];
    list.forEach(function (g) { if (g.group && groups.indexOf(g.group) < 0) groups.push(g.group); });
    var grid = h("div", { class: "cards" });
    var chips = h("div", { class: "chips", role: "group", "aria-label": "Filter by group" });
    var q = h("input", { type: "search", placeholder: "Search galleries", "aria-label": "Search galleries" });
    var empty = h("p", { class: "empty", hidden: true });

    function drawChips() {
      chips.replaceChildren();
      if (groups.length < 3) return;
      groups.forEach(function (g) {
        chips.append(h("button", { type: "button", class: "chip" + (g === group ? " on" : ""), onclick: function () { group = g; drawChips(); draw(); } }, g));
      });
    }
    function draw() {
      var s = q.value.trim().toLowerCase();
      var shown = list.filter(function (g) {
        if (group !== "All" && g.group !== group) return false;
        return !s || [g.title, g.location, g.group, g.description, niceDate(g.date)].join(" ").toLowerCase().indexOf(s) >= 0;
      });
      grid.replaceChildren.apply(grid, shown.map(card));
      empty.hidden = shown.length > 0;
      empty.textContent = list.length ? "No gallery matches your search." : "No photo galleries yet.";
    }
    q.addEventListener("input", draw);

    var latest = list[0];
    app.replaceChildren(
      topBar("gal"),
      h("main", { class: "lib", id: "main" },
        h("section", { class: "gal-intro" },
          h("span", { class: "kick", text: "Photo Gallery" }),
          h("h1", { text: "Moments from our events" }),
          h("div", { class: "tribar" }, h("i"), h("i"), h("i")),
          h("label", { class: "search" }, h("span", { class: "ico", html: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>' }), q)),
        latest ? h("p", { class: "sr-only", text: list.length + " galleries" }) : null,
        h("div", { class: "shelf-head" }, h("h2", { text: "All Galleries" }), chips),
        grid, empty),
      footer());
    document.title = "Photo Gallery | " + SITE;
    drawChips();
    draw();
  }

  function card(g) {
    var img = h("img", { alt: "", loading: "lazy", decoding: "async" });
    var cover = h("span", { class: "card-cover" }, img,
      g.group ? h("span", { class: "badge", text: g.group }) : null,
      h("span", { class: "count" }, icon("camera"), String(g.count)));
    setSrc(img, g.cover, sizeFor(Math.min(560, window.innerWidth)));
    return h("a", { class: "card", href: encodeURIComponent(g.slug) + "/" },
      cover,
      h("span", { class: "t", text: g.title }),
      h("span", { class: "m", text: [niceDate(g.date), g.location].filter(Boolean).join(" • ") }));
  }

  /* =====================================================================
     ONE GALLERY
     ===================================================================== */
  var S = { g: null, cols: [], active: 0, list: [], favs: null, shown: 0, colCount: 0, colEls: [], colH: [], large: false, el: {} };

  function renderGallery(g) {
    S.g = g;
    S.cols = g.collections.map(function (c, ci) {
      return { name: c.name, folder: c.folder, photos: c.photos.map(function (p) { return { id: p[0], name: p[1], w: p[2] || 3, h: p[3] || 2, c: ci }; }) };
    });
    S.total = S.cols.reduce(function (n, c) { return n + c.photos.length; }, 0);
    S.favs = new Set(store.get("gallery-fav:" + g.slug, []));
    S.large = store.get("gallery-large", false);
    document.title = g.title + " | Photo Gallery";

    var coverImg = h("img", { alt: "", fetchpriority: "high" });
    var go = function () { document.getElementById("main").scrollIntoView({ behavior: "smooth" }); };
    var cover = h("section", { class: "cover" },
      coverImg, h("div", { class: "cover-shade" }),
      h("a", { class: "cover-brand", href: ROOT + "gallery/" }, icon("back"), "All galleries"),
      h("div", { class: "cover-text" },
        g.group ? h("span", { class: "kick", text: g.group }) : null,
        h("h1", { text: g.title }),
        h("div", { class: "tribar" }, h("i"), h("i"), h("i")),
        h("p", { class: "cover-date", text: [niceDate(g.date), g.location].filter(Boolean).join("  •  ") }),
        h("button", { class: "btn", type: "button", onclick: go }, "View gallery")),
      h("button", { class: "cover-down", type: "button", "aria-label": "Scroll to the photos", onclick: go }, icon("down")));
    setSrc(coverImg, g.cover, sizeFor(Math.max(window.innerWidth, window.innerHeight)));

    S.el = {
      bar: h("div", { class: "bar" }),
      tabs: h("nav", { class: "tabs", "aria-label": "Collections" }),
      tools: h("div", { class: "collection-tools" }),
      grid: h("div", { class: "grid", role: "list" }),
      sentinel: h("div", { class: "sentinel", "aria-hidden": "true" })
    };
    app.replaceChildren(cover,
      h("div", { class: "sticky" }, S.el.bar, S.el.tabs),
      h("main", { id: "main", class: "photos" },
        g.description ? h("p", { class: "intro", text: g.description }) : null,
        S.el.tools, S.el.grid, S.el.sentinel),
      footer());

    drawBar();
    var params = new URLSearchParams(location.search);
    var startPhoto = (location.hash.match(/p=([-\w]+)/) || [])[1];
    var start = Math.max(0, S.cols.findIndex(function (c) { return slugify(c.name) === params.get("c"); }));
    if (params.get("c") === "favourites" && S.favs.size) start = "fav";
    if (startPhoto) {
      var at = S.cols.findIndex(function (c) { return c.photos.some(function (p) { return p.id === startPhoto; }); });
      if (at >= 0) start = at;
    }
    select(start, true);
    if (startPhoto) {
      var i = S.list.findIndex(function (p) { return p.id === startPhoto; });
      if (i >= 0) openLightbox(i, true);
    }
    new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) fill(); }, { rootMargin: "1200px 0px" }).observe(S.el.sentinel);
    var rt;
    window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (columnCount() !== S.colCount) layout(false); }, 150); });
  }

  function drawBar() {
    var g = S.g;
    S.el.favBtn = h("button", { class: "tool fav-count", type: "button", title: "Favourites", "aria-label": "Show favourites",
      onclick: function () { if (S.favs.size) select("fav"); else toast("Tap the ♥ on a photo to add it to your favourites"); } },
      icon("heart"), h("span", { class: "n" }));
    S.el.bar.replaceChildren(
      h("div", { class: "bar-title" },
        h("a", { href: ROOT + "gallery/", class: "bar-brand" }, h("img", { src: ROOT + "assets/logo.svg", alt: "" }), "Photo Gallery"),
        h("span", { class: "bar-name", text: g.title })),
      h("div", { class: "bar-tools" },
        S.el.favBtn,
        g.downloads ? h("a", { class: "tool", href: folderUrl(g.folder), target: "_blank", rel: "noopener", title: "Download all (opens Google Drive)", "aria-label": "Download all photos" }, icon("download")) : null,
        h("button", { class: "tool", type: "button", title: "Share gallery", "aria-label": "Share gallery", onclick: function () { share(g.title, location.origin + location.pathname); } }, icon("share")),
        h("button", { class: "tool", type: "button", title: "Slideshow", "aria-label": "Play slideshow", onclick: function () { if (S.list.length) { openLightbox(0); play(true); } } }, icon("play")),
        h("button", { class: "tool size-toggle" + (S.large ? " on" : ""), type: "button", title: "Larger photos", "aria-label": "Larger photos", "aria-pressed": String(S.large),
          onclick: function (e) { S.large = !S.large; store.set("gallery-large", S.large); e.currentTarget.classList.toggle("on", S.large); e.currentTarget.setAttribute("aria-pressed", String(S.large)); layout(false); } }, icon("grid"))));
    drawTabs();
  }

  function drawTabs() {
    var tabs = S.cols.map(function (c, i) {
      return h("button", { type: "button", class: "tab" + (S.active === i ? " on" : ""), "aria-current": S.active === i ? "true" : null, onclick: function () { select(i); } },
        c.name, h("small", { text: String(c.photos.length) }));
    });
    if (S.favs.size) tabs.push(h("button", { type: "button", class: "tab tab-fav" + (S.active === "fav" ? " on" : ""), "aria-current": S.active === "fav" ? "true" : null, onclick: function () { select("fav"); } },
      icon("heart"), "Favourites", h("small", { text: String(S.favs.size) })));
    S.el.tabs.replaceChildren.apply(S.el.tabs, tabs);
    S.el.tabs.hidden = tabs.length < 2;
    S.el.favBtn.querySelector(".n").textContent = S.favs.size ? String(S.favs.size) : "";
  }

  function select(which, initial) {
    S.active = which;
    if (which === "fav") {
      var seen = new Set();
      S.list = S.cols.reduce(function (a, c) { return a.concat(c.photos); }, []).filter(function (p) { return S.favs.has(p.id) && !seen.has(p.id) && seen.add(p.id); });
    } else S.list = S.cols[which].photos;
    drawTabs();
    drawTools();
    if (!initial) {
      var url = new URL(location.href);
      var c = which === "fav" ? "favourites" : (which === 0 ? "" : slugify(S.cols[which].name));
      if (c) url.searchParams.set("c", c); else url.searchParams.delete("c");
      url.hash = "";
      history.replaceState(history.state, "", url);
      var y = S.el.tools.getBoundingClientRect().top, bar = document.querySelector(".sticky").offsetHeight;
      if (y < bar) window.scrollTo({ top: window.scrollY + y - bar - 16 });
    }
    layout(true);
  }

  function drawTools() {
    var g = S.g, kids = [];
    if (S.active === "fav") {
      var names = S.list.map(function (p) { return baseName(p.name); });
      var text = 'My favourite photos from "' + g.title + '" (' + names.length + "):\n" + names.join(", ") + "\n" + location.origin + location.pathname;
      kids.push(h("p", { text: S.list.length + " favourite" + (S.list.length === 1 ? "" : "s") + ", saved on this device." }));
      if (B.whatsapp) kids.push(h("a", { class: "btn small", href: "https://wa.me/" + B.whatsapp + "?text=" + encodeURIComponent(text.slice(0, 1800)), target: "_blank", rel: "noopener" }, "Send my list on WhatsApp"));
      else kids.push(h("button", { class: "btn small", type: "button", onclick: function () { copy(text, "List copied: paste it in WhatsApp"); } }, "Copy my list"));
      kids.push(h("button", { class: "btn small ghost", type: "button", onclick: function () { if (confirm("Clear all favourites in this gallery?")) { S.favs.clear(); saveFavs(); select(0); } } }, "Clear"));
    } else if (S.cols.length > 1) {
      var c = S.cols[S.active];
      kids.push(h("p", { text: c.photos.length + " photo" + (c.photos.length === 1 ? "" : "s") + " in " + c.name + " • " + S.total + " in this gallery" }));
      if (g.downloads) kids.push(h("a", { class: "btn small ghost", href: folderUrl(c.folder), target: "_blank", rel: "noopener" }, icon("download"), "Download " + c.name));
    } else {
      kids.push(h("p", { text: S.total + " photo" + (S.total === 1 ? "" : "s") }));
    }
    S.el.tools.replaceChildren.apply(S.el.tools, kids);
  }

  /* ---------- masonry grid: each photo goes into the shortest column ---------- */
  function columnCount() {
    var w = S.el.grid.clientWidth || window.innerWidth;
    var base = w < 560 ? 2 : w < 900 ? 3 : w < 1400 ? 4 : 5;
    return Math.max(1, S.large ? base - 1 : base);
  }
  function layout(reset) {
    S.colCount = columnCount();
    S.colEls = [];
    for (var i = 0; i < S.colCount; i++) S.colEls.push(h("div", { class: "col", role: "presentation" }));
    S.colH = S.colEls.map(function () { return 0; });
    S.el.grid.replaceChildren.apply(S.el.grid, S.colEls);
    var keep = reset ? 0 : S.shown;
    S.shown = 0;
    more(Math.max(keep, 40));
    fill();
  }
  function fill() {
    if (S.shown >= S.list.length || !S.el.sentinel.isConnected) return;
    if (S.el.sentinel.getBoundingClientRect().top < window.innerHeight + 1200) { more(); requestAnimationFrame(fill); }
  }
  function more(n) {
    var end = Math.min(S.list.length, S.shown + (n || 60));
    var size = sizeFor((S.el.grid.clientWidth || window.innerWidth) / S.colCount);
    for (var i = S.shown; i < end; i++) {
      var p = S.list[i], k = 0;
      for (var j = 1; j < S.colCount; j++) if (S.colH[j] < S.colH[k] - 1) k = j;
      S.colH[k] += p.h / p.w;
      S.colEls[k].append(tile(p, i, size));
    }
    S.shown = end;
  }
  function tile(p, i, size) {
    var img = h("img", { alt: baseName(p.name), loading: "lazy", decoding: "async", draggable: "false" });
    var on = S.favs.has(p.id);
    var t = h("figure", { class: "tile", role: "listitem", style: "aspect-ratio:" + p.w + "/" + p.h, "data-id": p.id },
      h("button", { type: "button", class: "tile-open", "aria-label": "Open " + baseName(p.name), onclick: function () { openLightbox(i); } }, img),
      h("button", { type: "button", class: "tile-fav" + (on ? " on" : ""), "aria-label": "Favourite", "aria-pressed": String(on), onclick: function (e) { e.stopPropagation(); toggleFav(p); } }, icon("heart")),
      S.g.downloads ? h("a", { class: "tile-dl", href: downloadUrl(p), target: "_blank", rel: "noopener", "aria-label": "Download " + p.name, onclick: function (e) { e.stopPropagation(); } }, icon("download")) : null);
    if (!S.g.downloads) t.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    setSrc(img, p.id, size);
    return t;
  }

  function saveFavs() { store.set("gallery-fav:" + S.g.slug, Array.from(S.favs)); }
  function toggleFav(p) {
    var on = !S.favs.has(p.id);
    if (on) S.favs.add(p.id); else S.favs.delete(p.id);
    saveFavs();
    document.querySelectorAll('.tile[data-id="' + p.id + '"] .tile-fav').forEach(function (b) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    if (LB.el && LB.list[LB.i] === p) LB.el.fav.classList.toggle("on", on);
    if (S.active === "fav" && !on && !LB.open) { select(S.favs.size ? "fav" : 0); return; }
    drawTabs();
    if (S.active === "fav") drawTools();
  }

  /* =====================================================================
     PHOTO VIEWER
     ===================================================================== */
  var LB = { open: false, i: 0, list: [], el: null, timer: null, pushed: false };

  function buildLightbox() {
    var img = h("img", { alt: "", class: "lb-img", draggable: "false" });
    var fav = h("button", { type: "button", class: "lb-btn lb-fav", "aria-label": "Favourite (F)", onclick: function () { toggleFav(LB.list[LB.i]); } }, icon("heart"));
    var dl = h("a", { class: "lb-btn lb-dl", target: "_blank", rel: "noopener", "aria-label": "Download this photo" }, icon("download"));
    var playBtn = h("button", { type: "button", class: "lb-btn", "aria-label": "Play slideshow", onclick: function () { play(!LB.timer); } }, icon("play"));
    var closeBtn = h("button", { type: "button", class: "lb-btn", "aria-label": "Close", onclick: function () { closeLightbox(); } }, icon("close"));
    var count = h("span", { class: "lb-count" }), name = h("span", { class: "lb-name" });
    var stage = h("div", { class: "lb-stage" }, img, h("span", { class: "spinner lb-spin", "aria-hidden": "true" }));
    var root = h("div", { class: "lb", role: "dialog", "aria-modal": "true", "aria-label": "Photo viewer", hidden: true },
      h("div", { class: "lb-top" },
        h("div", { class: "lb-info" }, name, count),
        h("div", { class: "lb-tools" }, fav, dl,
          h("button", { type: "button", class: "lb-btn", "aria-label": "Share this photo", onclick: function () { share(S.g.title, hashFor(LB.list[LB.i])); } }, icon("share")),
          playBtn, closeBtn)),
      stage,
      h("button", { type: "button", class: "lb-nav lb-prev", "aria-label": "Previous photo", onclick: function () { step(-1); } }, icon("prev")),
      h("button", { type: "button", class: "lb-nav lb-next", "aria-label": "Next photo", onclick: function () { step(1); } }, icon("next")),
      h("div", { class: "lb-progress" }));
    root.addEventListener("contextmenu", function (e) { if (!S.g.downloads) e.preventDefault(); });
    document.body.append(root);

    // swipe left/right for the next photo, down to close; tap beside the photo to close
    var x0 = null, y0 = 0;
    stage.addEventListener("pointerdown", function (e) { x0 = e.clientX; y0 = e.clientY; });
    stage.addEventListener("pointerup", function (e) {
      if (x0 == null) return;
      var dx = e.clientX - x0, dy = e.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
      else if (dy > 90) closeLightbox();
      else if (Math.abs(dx) < 6 && Math.abs(dy) < 6 && e.target === stage) closeLightbox();
    });
    document.addEventListener("keydown", function (e) {
      if (!LB.open) return;
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "Escape") closeLightbox();
      else if (e.key === " ") { e.preventDefault(); play(!LB.timer); }
      else if (e.key === "f" || e.key === "F") toggleFav(LB.list[LB.i]);
    });
    LB.el = { root: root, img: img, fav: fav, dl: dl, playBtn: playBtn, closeBtn: closeBtn, count: count, name: name };
  }

  function hashFor(p) { var u = new URL(location.href); u.hash = "p=" + p.id; return u.href; }

  function openLightbox(i, fromAddress) {
    if (!LB.el) buildLightbox();
    LB.list = S.list.slice();
    LB.open = true;
    LB.el.root.hidden = false;
    LB.el.root.classList.toggle("no-dl", !S.g.downloads);
    document.documentElement.classList.add("lb-open");
    LB.lastFocus = document.activeElement;
    if (!fromAddress) { history.pushState({ lb: true }, "", hashFor(LB.list[i])); LB.pushed = true; }
    show(i);
    LB.el.closeBtn.focus({ preventScroll: true });
  }

  function closeLightbox(fromHistory) {
    if (!LB.open) return;
    play(false);
    LB.open = false;
    LB.el.root.hidden = true;
    document.documentElement.classList.remove("lb-open");
    var p = LB.list[LB.i];
    if (!fromHistory) {
      if (LB.pushed) { LB.pushed = false; history.back(); }
      else { var u = new URL(location.href); u.hash = ""; history.replaceState(null, "", u); }
    }
    var t = p && document.querySelector('.tile[data-id="' + p.id + '"]');
    if (t) { var r = t.getBoundingClientRect(); if (r.top < 120 || r.bottom > window.innerHeight) t.scrollIntoView({ block: "center" }); }
    if (LB.lastFocus && LB.lastFocus.focus) LB.lastFocus.focus({ preventScroll: true });
    if (S.active === "fav" && LB.list.some(function (q) { return !S.favs.has(q.id); })) select(S.favs.size ? "fav" : 0, true);
  }
  window.addEventListener("popstate", function () { if (LB.open && !/p=/.test(location.hash)) { LB.pushed = false; closeLightbox(true); } });

  function step(d) { if (LB.list.length) show((LB.i + d + LB.list.length) % LB.list.length); }

  function show(i) {
    LB.i = i;
    var p = LB.list[i], el = LB.el;
    var big = sizeFor(Math.max(window.innerWidth, window.innerHeight * (p.w / p.h)));
    el.name.textContent = baseName(p.name);
    el.count.textContent = (i + 1) + " / " + LB.list.length;
    el.fav.classList.toggle("on", S.favs.has(p.id));
    el.dl.href = downloadUrl(p);
    el.root.classList.add("busy");
    el.img.classList.remove("loaded");
    el.img.alt = baseName(p.name);
    // show the grid's copy at once (already loaded), then swap in the sharp one
    var small = document.querySelector('.tile[data-id="' + p.id + '"] img.loaded');
    if (small) { el.img.src = small.currentSrc || small.src; el.img.classList.add("loaded"); }
    var hi = new Image();
    setSrc(hi, p.id, big, function () { el.root.classList.remove("busy"); });
    hi.addEventListener("load", function () { if (LB.list[LB.i] === p) { el.img.src = hi.src; el.img.classList.add("loaded"); el.root.classList.remove("busy"); } });
    history.replaceState(history.state, "", hashFor(p));
    [1, -1].forEach(function (d) {                       // get the neighbours ready
      var q = LB.list[(i + d + LB.list.length) % LB.list.length];
      if (q && q !== p) setSrc(new Image(), q.id, sizeFor(Math.max(window.innerWidth, window.innerHeight * (q.w / q.h))), function () {});
    });
    if (LB.timer) restartProgress();
  }

  function play(on) {
    clearInterval(LB.timer);
    LB.timer = null;
    if (!LB.el) return;
    LB.el.root.classList.toggle("playing", !!on);
    LB.el.playBtn.replaceChildren(icon(on ? "pause" : "play"));
    LB.el.playBtn.setAttribute("aria-label", on ? "Pause slideshow" : "Play slideshow");
    if (!on) return;
    LB.timer = setInterval(function () { step(1); }, 4000);
    restartProgress();
  }
  function restartProgress() {
    var bar = LB.el.root.querySelector(".lb-progress");
    bar.style.animation = "none";
    void bar.offsetWidth;
    bar.style.animation = "lb-progress 4s linear";
  }

  /* ---------- start ---------- */
  if (B.slug) {
    load("photos.json").then(renderGallery).catch(function () { fail("Gallery not found", "This gallery could not be loaded. It may have been taken down."); });
  } else {
    load("galleries.json").then(function (j) { renderList(j.galleries || []); }).catch(function () { fail("Photo Gallery", "The galleries could not be loaded. Please try again."); });
  }
})();
