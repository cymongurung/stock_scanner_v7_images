/* extras.js - adds (1) photos and (2) the extra-discount % + price after discount
   to the v7 scanner. Load it AFTER app.js and promo-data.js. It does not change app.js. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const z = s => String(s == null ? "" : s).replace(/\D/g, "").replace(/^0+/, "");
  const nz = v => Number(String(v == null ? "" : v).replace(/,/g, "")) || 0;

  /* ---------- extra discount (from promo-data.js) ---------- */
  const promo = new Map();
  (window.PROMO_ROWS || []).forEach(r => {
    const v = { pct: r[2], orig: r[3], fin: r[4] };
    if (r[0]) promo.set(r[0], v);
    if (r[1]) promo.set(r[1], v);
  });
  const promoFor = x => {
    const v = promo.get(z(x.barcode)) || promo.get(z(x.productId));
    if (!v) return null;
    if (v.orig > 0) return v;                              // file has its own price
    const r = nz(x.retailPrice);                           // no price in file: use the stock file's retail price
    return { pct: v.pct, orig: r, fin: r > 0 ? Math.round(r * (1 - v.pct / 100) * 100) / 100 : 0 };
  };
  const pSide = p => `<span class="x-promo"><b>Extra ${p.pct}% OFF</b>${p.fin > 0 ? `<span>${money(p.fin)}</span>` : ""}</span>`;
  function pBox(p, x) {
    const diff = Math.abs(nz(x.retailPrice) - p.orig) > 0.5
      ? `<small> (discount file price ${money(p.orig)})</small>` : "";
    return `<div class="x-pbox"><b>Extra ${p.pct}% OFF</b>${p.fin > 0 ? `<strong>${money(p.fin)}</strong>price after discount${diff}` : ""}</div>`;
  }

  /* ---------- fixtures (from fixture-data.js) ---------- */
  const fix = new Map();
  (window.FIXTURE_ROWS || []).forEach(r => {
    const v = { fx: String(r[2]).split(/\s*;\s*/).filter(Boolean), sc: r[3], oh: r[4] };
    if (r[0]) fix.set(r[0], v);
    if (r[1]) fix.set(r[1], v);
  });
  const fixFor = x => fix.get(z(x.barcode)) || fix.get(z(x.productId)) || null;
  const fxSort = (a, b) => (+a) - (+b) || String(a).localeCompare(b);
  const ownFx = x => { const f = fixFor(x); return f ? f.fx.slice().sort(fxSort) : []; };
  function fixStyle(x) {                              // fixtures of every size of this style
    const s = new Set();
    (x.vpn ? byVpn(x.vpn) : [x]).forEach(i => ownFx(i).forEach(n => s.add(n)));
    return [...s].sort(fxSort);
  }
  function fBox(x) {
    const f = fixFor(x), own = ownFx(x), others = fixStyle(x).filter(n => !own.includes(n));
    if (!own.length && !others.length) return "";
    return `<div class="x-fixbox"><b>Fixture</b>` +
      (own.length ? `<div>${own.map(n => `<span class="x-fx">${esc(n)}</span>`).join("")}</div><small>Stock take: scanned ${f.sc} - on hand ${f.oh}</small>`
                  : `<small>This size is not in the fixture list</small>`) +
      (others.length ? `<small>Other sizes of this style: ${esc(others.join(", "))}</small>` : "") + `</div>`;
  }
  function fLine(x, union) {
    const a = union ? fixStyle(x) : ownFx(x);
    return a.length ? `<small class="x-fixline">Fixture ${esc(a.join(", "))}</small>` : "";
  }

  /* ---------- photos ---------- */
  const imgMap = new Map();
  const BASE = "https://www.thedealoutlet.com/dw/image/v2/BGBX_PRD/on/demandware.static/-/Sites-thedealoutlet-master-catalog/default/images/";
  const safe = v => String(v).replace(/[^A-Za-z0-9._-]/g, "_");
  const SZ = big => big ? "sw=669&sh=1124" : "sw=300&sh=450";
  let vpnIdx = null, vpnSrc = null;
  function byVpn(v) {
    if (vpnSrc !== inventory) {
      vpnSrc = inventory; vpnIdx = new Map();
      inventory.forEach(x => { if (!x.vpn) return; if (!vpnIdx.has(x.vpn)) vpnIdx.set(x.vpn, []); vpnIdx.get(x.vpn).push(x); });
    }
    return vpnIdx.get(v) || [];
  }
  function cands(x, big) {
    const key = x.vpn || "", m = key && imgMap.get(key);
    if (m) return [m.replace(/sw=\d+&sh=\d+/, SZ(big))];
    const ids = (key ? byVpn(key) : [x]).map(r => r.productId).filter(Boolean).sort().slice(0, 6);
    return (key ? ["images/" + safe(key) + ".jpg"] : []).concat(ids.map(i => BASE + i + "_1.jpg?" + SZ(big)));
  }
  const gUrl = (b, v) => "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent((b || "") + " " + (v || ""));
  function photo(x, cls) {
    const l = cands(x, cls === "x-lg");
    if (!l.length) return "";
    return `<div class="x-ph ${cls}" data-b="${esc(x.brand)}" data-v="${esc(x.vpn || x.productId)}"><img loading="lazy" alt="" referrerpolicy="no-referrer" src="${esc(l[0])}" data-c='${esc(JSON.stringify(l.slice(1)))}'><span>No photo<br>tap to search Google</span></div>`;
  }
  fetch("images.csv").then(r => r.ok ? r.text() : "").then(t => {
    t.split(/\r?\n/).forEach(l => {
      const p = l.split(","), k = (p[0] || "").trim(), u = (p[1] || "").trim();
      if (k && /^https?:/.test(u)) imgMap.set(k, u);
    });
  }).catch(() => {});

  document.addEventListener("error", e => {          // try next photo address, then show "No photo"
    const im = e.target;
    if (!im || im.tagName !== "IMG" || !im.closest || !im.closest(".x-ph")) return;
    let c = []; try { c = JSON.parse(im.dataset.c || "[]"); } catch (_) {}
    if (c.length) { im.dataset.c = JSON.stringify(c.slice(1)); im.src = c[0]; }
    else im.closest(".x-ph").classList.add("no");
  }, true);
  document.addEventListener("click", e => {          // big photo on the product card
    const p = e.target.closest && e.target.closest(".x-ph.x-lg");
    if (!p) return;
    if (p.classList.contains("no")) { window.open(gUrl(p.dataset.b, p.dataset.v), "_blank"); return; }
    let lb = $("x-lb");
    if (!lb) { lb = document.createElement("div"); lb.id = "x-lb"; lb.innerHTML = "<img alt=''>"; lb.onclick = () => { lb.style.display = "none"; }; document.body.appendChild(lb); }
    lb.firstChild.src = p.querySelector("img").src; lb.style.display = "flex";
  });

  const st = document.createElement("style");
  st.textContent = `
.x-ph{background:#fff;border:1px solid #d9dde3;border-radius:10px;overflow:hidden;display:flex;align-items:center;justify-content:center}
.x-ph img{width:100%;height:100%;object-fit:contain}
.x-ph span{display:none;font-size:11px;color:#667085;text-align:center;padding:4px}
.x-ph.no{background:#f2f4f7}.x-ph.no img{display:none}.x-ph.no span{display:block}
.x-th{flex:0 0 54px;width:54px;height:68px;margin-right:12px}
.x-lg{width:100%;max-width:320px;height:300px;margin:12px auto;cursor:pointer}
.x-photo-wrap{margin:14px 0}.x-rpph{margin:6px 0}
.x-link{display:inline-block;margin:6px 8px 0 0;padding:8px 12px;border:1px solid #d9dde3;border-radius:10px;color:#175cd3;text-decoration:none;font-size:14px;background:#fff}
.x-promo{display:flex;flex-direction:column;align-items:flex-end;color:#b42318;font-size:12.5px;line-height:1.25}.x-promo b{font-weight:800}
.x-pbox{margin-top:8px;padding:8px 10px;border-radius:10px;background:#fff4ed;border:1px solid #f9c9a6;color:#93370d;font-size:13px}
.x-fixbox{margin-top:10px;padding:8px 10px;border-radius:10px;background:#eef4ff;border:1px solid #c7d7fe;color:#1d3a8a;font-size:13px}
.x-fixbox small{display:block;margin-top:3px}.x-fx{display:inline-block;background:#1d4ed8;color:#fff;border-radius:8px;padding:2px 10px;margin:4px 6px 0 0;font-weight:700;font-size:15px}
.x-fixline{display:block;font-size:12px;color:#1d4ed8;margin-top:2px}
.x-pbox b{display:block}.x-pbox strong{display:block;font-size:18px;color:#b42318}
.kw-item:has(.x-th),.select-match:has(.x-th){display:flex!important;align-items:center}
.kw-item:has(.x-th) .kw-main{flex:1;min-width:0;text-align:left}
.select-match .x-promo{margin-left:auto}
#x-lb{display:none;position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:9999;align-items:center;justify-content:center;padding:12px}
#x-lb img{max-width:100%;max-height:92vh;background:#fff;border-radius:12px}`;
  document.head.appendChild(st);

  /* ---------- put photo + discount into what app.js draws ---------- */
  function dProduct() {                              // Scanner page: one product card
    const card = document.querySelector("#resultArea .result-card");
    if (!card || card.dataset.xd || !card.querySelector(".metrics")) return;
    const rows = [...card.querySelectorAll(".detail-row")];
    const val = n => { const r = rows.find(r => r.firstElementChild && r.firstElementChild.textContent.trim() === n); return r ? r.querySelector("strong").textContent.replace(/↗/g, "").trim() : ""; };
    const pid = normalize(val("Product ID")), bc = normalize(val("Barcode"));
    const x = inventory.find(i => i.productId === pid && i.barcode === bc) || inventory.find(i => i.productId === pid) || inventory.find(i => i.barcode === bc);
    if (!x) return;
    card.dataset.xd = "1";
    const p = promoFor(x), m = card.querySelector(".metrics .metric");
    if (p && m) m.insertAdjacentHTML("beforeend", pBox(p, x));
    const mt = card.querySelector(".metrics"), fb = fBox(x);
    if (mt && fb) mt.insertAdjacentHTML("afterend", fb);
    const det = card.querySelector(".details"), ph = photo(x, "x-lg");
    card.__x = x;                                      // share.js reads this to know which item the card shows
    if (det) det.insertAdjacentHTML("afterend", `<div class="x-photo-wrap">${ph}<div>${ph ? `<a class="x-link" target="_blank" rel="noopener" href="${gUrl(x.brand, x.vpn || x.productId)}">Find photos on Google</a>` : ""}<button type="button" class="x-link x-share">📤 Share on WhatsApp</button></div></div>`);
  }
  function dMulti() {                                // Scanner page: "Multiple matches" buttons
    const btns = [...document.querySelectorAll("#resultArea .select-match:not([data-xd])")];
    if (!btns.length) return;
    const items = findProduct($("searchInput").value);
    btns.forEach(b => {
      b.dataset.xd = "1";
      const x = items[+b.dataset.i]; if (!x || !b.textContent.includes(x.productId)) return;
      const t = photo(x, "x-th"), p = promoFor(x);
      if (t) b.insertAdjacentHTML("afterbegin", t);
      if (p) b.insertAdjacentHTML("beforeend", pSide(p));
    });
  }
  function dKw(root, getItems, union) {                     // keyword search + Analyze Data lists
    if (!root || !root.querySelector(".details.kw-list .kw-item[data-i]:not([data-xd])")) return;
    const items = getItems();
    root.querySelectorAll(".details.kw-list .kw-item[data-i]:not([data-xd])").forEach(b => {
      b.dataset.xd = "1";
      const x = items[+b.dataset.i];
      if (!x || !b.textContent.includes(x.description || x.productId)) return;
      const t = photo(x, "x-th"), p = promoFor(x), s = b.querySelector(".kw-side");
      const k = b.querySelector(".kw-main"), fl = fLine(x, union);
      if (k && fl) k.insertAdjacentHTML("beforeend", fl);
      if (t) b.insertAdjacentHTML("afterbegin", t);
      if (p && s) s.insertAdjacentHTML("beforeend", pSide(p));
    });
  }
  function kwItems() {                               // same search rule as keywordSearch() in app.js
    const words = clean($("keywordInput").value).toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const m = inventory.filter(x => { const h = `${x.description} ${x.brand} ${x.vpn}`.toLowerCase(); return words.every(w => h.includes(w)); });
    m.sort((a, b) => ((nz(a.closingSoh) > 0 ? 0 : 1) - (nz(b.closingSoh) > 0 ? 0 : 1)) || a.description.localeCompare(b.description));
    return m.slice(0, KEYWORD_MAX_RESULTS);
  }
  function dRep() {                                  // Replenishment cards
    document.querySelectorAll("#rpResult .rp-head:not([data-xd])").forEach(h => {
      h.dataset.xd = "1";
      const m = (h.querySelector("small") || {}).textContent; const v = m && m.match(/VPN\s+(.+)$/);
      const x = v && byVpn(v[1].trim())[0]; if (!x) return;
      const ph = photo(x, "x-th"); if (ph) h.insertAdjacentHTML("afterend", `<div class="x-rpph">${ph}</div>`);
    });
  }
  let raf = 0;
  function run() {
    raf = 0;
    try {
      dProduct(); dMulti();
      dKw($("resultArea"), kwItems, false);
      dKw($("analyzeResult"), () => analyzeRows.slice(0, analyzeLimit).map(r => r.item), !!($("anGroup") && $("anGroup").checked));
      dRep();
    } catch (e) { console.error("extras.js:", e); }
  }
  const sched = () => { if (!raf) raf = requestAnimationFrame(run); };
  ["resultArea", "analyzeResult", "rpResult"].forEach(id => { const el = $(id); if (el) new MutationObserver(sched).observe(el, { childList: true, subtree: true }); });
  window.XTRAS = { promoFor, cands, z, imgMap, pBox, pSide, fixFor, fBox, fLine, fixStyle, photo, byVpn, ownFx };
})();
