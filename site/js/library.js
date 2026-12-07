/* Magazine library: reads library.json (made by tools/build_site.py) and shows the shelf. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var MAGS = [], group = "All";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function link(m) { return "m/" + m.slug + "/"; }

  function featured() {
    var f = MAGS.filter(function (m) { return m.featured; })[0] || MAGS[0];
    if (!f) { return; }
    if (window.__legacyHash) { location.replace(link(f) + window.__legacyHash); return; }
    var el = $("featured");
    el.innerHTML =
      '<a class="cover" href="' + link(f) + '"><img src="' + link(f) + 'pages/page-01.jpg" alt="Cover of ' + esc(f.title) + '"></a>' +
      '<div>' +
        '<span class="kick">Latest issue' + (f.group ? " • " + esc(f.group) : "") + '</span>' +
        '<h1>' + esc(f.title) + '</h1>' +
        '<div class="tribar"><i></i><i></i><i></i></div>' +
        (f.edition ? '<div class="edition">' + esc(f.edition) + '</div>' : "") +
        (f.description ? '<p class="desc">' + esc(f.description) + '</p>' : "") +
        '<div class="actions">' +
          '<a class="btn" href="' + link(f) + '"><svg viewBox="0 0 24 24"><path d="M2 5h7a3 3 0 013 3v12a2 2 0 00-2-2H2zM22 5h-7a3 3 0 00-3 3v12a2 2 0 012-2h8z"/></svg>Read now</a>' +
          (f.pdf ? '<a class="btn ghost" href="' + link(f) + f.pdf + '" download>Download PDF</a>' : "") +
        '</div>' +
      '</div>';
    el.hidden = false;
  }

  function chips() {
    var groups = ["All"];
    MAGS.forEach(function (m) { if (m.group && groups.indexOf(m.group) < 0) { groups.push(m.group); } });
    var c = $("chips");
    c.innerHTML = "";
    if (groups.length < 3) { return; }          // no filter needed for a single group
    groups.forEach(function (g) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "chip" + (g === group ? " on" : ""); b.textContent = g;
      b.onclick = function () { group = g; chips(); grid(); };
      c.appendChild(b);
    });
  }

  function grid() {
    var q = $("q").value.trim().toLowerCase();
    var groups = [];
    MAGS.forEach(function (m) { if (m.group && groups.indexOf(m.group) < 0) { groups.push(m.group); } });
    var list = MAGS.filter(function (m) {
      if (group !== "All" && m.group !== group) { return false; }
      if (!q) { return true; }
      return [m.title, m.edition, m.group, m.description].join(" ").toLowerCase().indexOf(q) >= 0;
    });
    $("grid").innerHTML = list.map(function (m) {
      var gi = Math.max(0, groups.indexOf(m.group)) % 4;
      return '<a class="card" href="' + link(m) + '">' +
        '<span class="thumb"><img loading="lazy" src="' + link(m) + 'thumbs/page-01.jpg" alt="Cover of ' + esc(m.title) + '">' +
        (m.group ? '<span class="badge g' + gi + '">' + esc(m.group) + '</span>' : "") + '</span>' +
        '<span class="t">' + esc(m.title) + '</span>' +
        '<span class="m">' + esc([m.edition, m.pages ? m.pages + " pages" : ""].filter(Boolean).join(" • ")) + '</span>' +
      '</a>';
    }).join("");
    $("empty").hidden = list.length > 0;
  }

  $("q").addEventListener("input", grid);

  fetch("library.json", { cache: "no-cache" })
    .then(function (r) { return r.json(); })
    .then(function (j) { MAGS = j.magazines || []; featured(); chips(); grid(); })
    .catch(function () { $("empty").textContent = "The library could not be loaded."; $("empty").hidden = false; });
})();
