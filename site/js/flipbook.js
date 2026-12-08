/* Page-turning magazine reader (no external libraries).
   Each magazine folder holds pages/page-01.jpg ..., thumbs/... and meta.json. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var stage = $("stage"), book = $("book"), halfL = $("halfL"), halfR = $("halfR");
  var CFG = { title: document.title, pages: 36, pdf: null, contents: [] };
  var N = 36, mode = "", views = [], vi = 0, busy = false;
  var FLIP_MS = 750;

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function src(p) { return "pages/page-" + pad(p) + ".jpg"; }
  function thumb(p) { return "thumbs/page-" + pad(p) + ".jpg"; }
  function hd(p) { return "hd/page-" + pad(p) + ".jpg"; }

  // decoded-image cache: pages are decoded before a turn starts, so the
  // animation never stalls while the browser unpacks a big JPEG
  var cache = {};
  function ensure(p) {
    if (!p) { return Promise.resolve(); }
    if (cache[p]) { return cache[p].ready; }
    var im = new Image();
    im.decoding = "async";
    var ready = new Promise(function (res) {
      im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).then(res, res); };
      im.onerror = res;
    });
    im.src = src(p);
    cache[p] = { img: im, ready: ready };
    return ready;
  }
  function ensureAll(list, maxWait) {
    var all = Promise.all(list.map(ensure));
    return Promise.race([all, new Promise(function (r) { setTimeout(r, maxWait); })]);
  }

  // ---------------------------------------------------------------- views
  function buildViews() {
    views = [];
    if (mode === "spread") {
      views.push([null, 1]);
      for (var p = 2; p <= N; p += 2) { views.push([p, p + 1 <= N ? p + 1 : null]); }
    } else {
      for (var q = 1; q <= N; q++) { views.push([null, q]); }
    }
  }
  function viewOf(page) {
    page = Math.max(1, Math.min(N, page));
    for (var i = 0; i < views.length; i++) { if (views[i][0] === page || views[i][1] === page) { return i; } }
    return 0;
  }
  function firstPage(v) { return views[v][0] || views[v][1]; }

  // ---------------------------------------------------------------- drawing
  function setHalf(el, p) {
    var img = el.querySelector("img");
    if (!p) { el.classList.add("empty"); img.removeAttribute("src"); img.alt = ""; el.dataset.page = ""; return; }
    el.classList.remove("empty");
    if (img.getAttribute("src") !== src(p)) { img.src = src(p); }
    img.alt = "Page " + p;
    el.dataset.page = p;
  }
  function setOffset(v) {
    book.classList.toggle("off-left", mode === "spread" && v[0] === null);
    book.classList.toggle("off-right", mode === "spread" && v[1] === null);
  }
  function render() {
    var v = views[vi];
    setHalf(halfL, v[0]); setHalf(halfR, v[1]);
    setOffset(v);
    updateUI();
    preload(vi);
  }
  function preload(v) {
    // nearest pages first: next view, previous view, then two ahead
    [v + 1, v - 1, v + 2, v + 3].forEach(function (k) {
      if (k < 0 || k >= views.length) { return; }
      ensure(views[k][0]); ensure(views[k][1]);
    });
  }

  // ---------------------------------------------------------------- size + mode
  function layout() {
    var r = stage.getBoundingClientRect();
    var wantSpread = r.width >= 760 && r.width / r.height > 1.05;
    var newMode = wantSpread ? "spread" : "single";
    var keep = views.length ? firstPage(vi) : pageFromHash();
    if (newMode !== mode) {
      mode = newMode;
      book.classList.toggle("single", mode === "single");
      buildViews();
      vi = viewOf(keep);
    }
    var a = 210 / 297, padY = 28, padX = mode === "spread" ? 130 : 16;
    var h = r.height - padY, w = r.width - padX;
    var pw = mode === "spread" ? Math.min(h * a, w / 2) : Math.min(h * a, w);
    pw = Math.max(120, Math.floor(pw));
    book.style.setProperty("--pw", pw + "px");
    book.style.setProperty("--ph", Math.round(pw / a) + "px");
    render();
  }

  // ---------------------------------------------------------------- turning
  function face(cls, p) {
    var f = document.createElement("div");
    f.className = "face " + cls + (p ? "" : " blank");
    if (p) { var im = document.createElement("img"); im.src = src(p); im.alt = ""; f.appendChild(im); }
    var s = document.createElement("div"); s.className = "shade"; f.appendChild(s);
    return f;
  }

  function go(target) {
    if (busy || target === vi || target < 0 || target >= views.length) { return; }
    busy = true;
    var from = views[vi], to = views[target];
    // wait (briefly) until every page this turn shows is decoded
    ensureAll([from[0], from[1], to[0], to[1]], 600).then(function () {
      requestAnimationFrame(function () { turn(target); });
    });
  }

  function turn(target) {
    var dir = target > vi ? 1 : -1, from = views[vi], to = views[target];
    var leaf = document.createElement("div"), front, back, reverse = false;
    if (mode === "spread") {
      if (dir > 0) { leaf.className = "leaf from-right"; front = from[1]; back = to[0]; setHalf(halfR, to[1]); }
      else         { leaf.className = "leaf from-left";  front = from[0]; back = to[1]; setHalf(halfL, to[0]); }
    } else {
      leaf.className = "leaf from-right";
      if (dir > 0) { front = from[1]; back = null; setHalf(halfR, to[1]); }
      else         { front = to[1]; back = null; reverse = true; }
    }
    leaf.appendChild(face("front", front));
    leaf.appendChild(face("back", back));
    if (reverse) { leaf.style.transform = "rotateY(-180deg)"; }
    book.appendChild(leaf);
    setOffset(to);

    // force layout, then animate
    void leaf.offsetWidth;
    var anim = leaf.animate
      ? leaf.animate(reverse
          ? [{ transform: "rotateY(-180deg)" }, { transform: "rotateY(0deg)" }]
          : [{ transform: "rotateY(0deg)" }, { transform: dir > 0 || mode === "single" ? "rotateY(-180deg)" : "rotateY(180deg)" }],
          { duration: FLIP_MS, easing: "cubic-bezier(.45,.05,.35,1)", fill: "forwards" })
      : null;
    leaf.querySelectorAll(".shade").forEach(function (s) {
      if (s.animate) { s.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: FLIP_MS }); }
    });
    var done = function () {
      vi = target;
      render();
      if (leaf.parentNode) { leaf.parentNode.removeChild(leaf); }
      busy = false;
      writeHash();
    };
    if (anim) { anim.onfinish = done; } else { setTimeout(done, 30); }
  }
  function next() { go(vi + 1); }
  function prev() { go(vi - 1); }

  // ---------------------------------------------------------------- UI
  function updateUI() {
    var v = views[vi];
    var label = v[0] && v[1] ? v[0] + "–" + v[1] : String(v[0] || v[1]);
    $("pageInput").value = label;
    $("pageTotal").textContent = "/ " + N;
    var atStart = vi === 0, atEnd = vi === views.length - 1;
    $("btnFirst").disabled = $("btnPrev").disabled = $("arrowPrev").disabled = atStart;
    $("btnLast").disabled = $("btnNext").disabled = $("arrowNext").disabled = atEnd;
    var pages = [v[0], v[1]];
    document.querySelectorAll("#contentsList li").forEach(function (li) {
      var p = +li.dataset.page, cur = false;
      for (var i = 0; i < CFG.contents.length; i++) {
        if (CFG.contents[i].page === p) {
          var nextP = i + 1 < CFG.contents.length ? CFG.contents[i + 1].page : N + 1;
          var fp = firstPage(vi);
          cur = fp >= p && fp < nextP;
        }
      }
      li.classList.toggle("current", cur);
    });
    document.querySelectorAll("#thumbGrid button").forEach(function (b) {
      b.classList.toggle("current", pages.indexOf(+b.dataset.page) >= 0);
    });
  }

  function buildContents() {
    var ol = $("contentsList");
    ol.innerHTML = "";
    CFG.contents.forEach(function (c) {
      var li = document.createElement("li");
      li.dataset.page = c.page;
      var b = document.createElement("button");
      b.type = "button";
      b.innerHTML = '<span class="num">' + pad(c.page) + '</span><span class="t"></span>';
      b.querySelector(".t").textContent = c.title;
      b.onclick = function () { closePanels(); go(viewOf(c.page)); };
      li.appendChild(b); ol.appendChild(li);
    });
  }

  function buildThumbs() {
    var g = $("thumbGrid");
    if (g.childElementCount) { return; }
    for (var p = 1; p <= N; p++) {
      (function (p) {
        var b = document.createElement("button");
        b.type = "button"; b.dataset.page = p;
        b.innerHTML = '<img loading="lazy" alt="Page ' + p + '" src="' + thumb(p) + '"><span>' + p + "</span>";
        b.onclick = function () { closePanels(); go(viewOf(p)); };
        g.appendChild(b);
      })(p);
    }
    updateUI();
  }

  function openPanel(id) { closePanels(); $(id).hidden = false; }
  function closePanels() { ["panelContents", "panelThumbs", "zoom"].forEach(function (id) { $(id).hidden = true; }); }

  function openZoom() {
    var v = views[vi], body = $("zoomBody");
    body.innerHTML = "";
    var list = [v[0], v[1]].filter(Boolean);
    body.classList.toggle("two", list.length === 2 && window.innerWidth > 900);
    list.forEach(function (p) {
      var im = document.createElement("img");
      im.src = src(p);                                   // shows at once (already loaded)
      var big = new Image();                             // then swap in the sharper zoom image
      big.onload = function () { im.src = big.src; };
      big.src = hd(p);
      im.alt = "Page " + p; body.appendChild(im);
    });
    $("zoomTitle").textContent = list.length === 2 ? "Pages " + list[0] + "–" + list[1] : "Page " + list[0];
    openPanel("zoom");
  }

  function toast(msg) {
    var t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function share() {
    var url = location.href.split("#")[0] + "#p=" + firstPage(vi);
    if (navigator.share) { navigator.share({ title: CFG.title, url: url }).catch(function () {}); return; }
    if (navigator.clipboard) { navigator.clipboard.writeText(url).then(function () { toast("Link copied"); }); }
    else { prompt("Copy this link:", url); }
  }

  function fullscreen() {
    var d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); }
    else if (el.requestFullscreen) { el.requestFullscreen(); }
    else if (el.webkitRequestFullscreen) { el.webkitRequestFullscreen(); }
  }

  // ---------------------------------------------------------------- hash
  function pageFromHash() { var m = /p=(\d+)/.exec(location.hash); return m ? +m[1] : 1; }
  function writeHash() {
    var p = firstPage(vi);
    if (history.replaceState) { history.replaceState(null, "", p > 1 ? "#p=" + p : location.pathname + location.search); }
  }

  // ---------------------------------------------------------------- input
  function bind() {
    $("btnFirst").onclick = function () { go(0); };
    $("btnLast").onclick = function () { go(views.length - 1); };
    $("btnPrev").onclick = $("arrowPrev").onclick = prev;
    $("btnNext").onclick = $("arrowNext").onclick = next;
    $("btnContents").onclick = function () { $("panelContents").hidden ? openPanel("panelContents") : closePanels(); };
    $("btnThumbs").onclick = function () { buildThumbs(); openPanel("panelThumbs"); };
    $("btnZoom").onclick = openZoom;
    $("btnFull").onclick = fullscreen;
    $("btnShare").onclick = share;
    document.querySelectorAll("[data-close]").forEach(function (b) { b.onclick = closePanels; });

    var inp = $("pageInput");
    inp.addEventListener("focus", function () { inp.select(); });
    inp.addEventListener("change", function () { var n = parseInt(inp.value, 10); if (!isNaN(n)) { go(viewOf(n)); } inp.blur(); updateUI(); });

    document.addEventListener("keydown", function (e) {
      if (e.target.tagName === "INPUT") { return; }
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); prev(); }
      else if (e.key === "Home") { go(0); }
      else if (e.key === "End") { go(views.length - 1); }
      else if (e.key === "Escape") { closePanels(); }
    });

    // tap / click / swipe on the book
    var sx = 0, sy = 0, st = 0, down = false;
    stage.addEventListener("pointerdown", function (e) { down = true; sx = e.clientX; sy = e.clientY; st = Date.now(); });
    stage.addEventListener("pointerup", function (e) {
      if (!down) { return; }
      down = false;
      if (e.target.closest(".nav-arrow")) { return; }
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) { next(); } else { prev(); } return; }
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - st < 500) {
        var half = e.target.closest(".half");
        if (!half || half.classList.contains("empty")) { return; }
        if (mode === "spread") { if (half === halfR) { next(); } else { prev(); } }
        else {
          var r = half.getBoundingClientRect();
          if (e.clientX - r.left > r.width * 0.4) { next(); } else { prev(); }
        }
      }
    });
    stage.addEventListener("dblclick", openZoom);

    var rt;
    window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(layout, 120); });
    window.addEventListener("hashchange", function () { var t = viewOf(pageFromHash()); if (t !== vi) { go(t); } });
  }

  // ---------------------------------------------------------------- start
  function start() {
    N = CFG.pages || 36;
    if (CFG.pdf) { var d = $("btnDownload"); d.href = CFG.pdf; d.hidden = false; }
    if (!CFG.contents || !CFG.contents.length) { $("btnContents").hidden = true; }
    buildContents();
    bind();
    layout();
    var first = new Image();
    first.onload = first.onerror = function () { $("loading").hidden = true; book.hidden = false; layout(); };
    first.src = src(firstPage(vi));
  }

  fetch("meta.json", { cache: "no-cache" })
    .then(function (r) { return r.json(); })
    .then(function (j) { CFG = Object.assign(CFG, j); })
    .catch(function () {})
    .then(start);
})();
