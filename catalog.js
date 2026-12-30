/* catalog.js - pick items anywhere in the app and make a 3 x 3 photo catalog.
   1) adds a tick box on the left of every result (questions, keyword search, multiple matches,
      Analyze Data, Replenishment) and an "Add to catalog" button on the item card,
   2) shows a "Make catalog" button (bottom right) when something is ticked,
   3) opens the catalog pages: photo, price, name and code. Print = save as PDF.
   Stock numbers, sizes and fixtures are never shown, because the catalog goes to customers.
   Load AFTER app.js, extras.js, smart.js and share.js. */
(function () {
  "use strict";
  const X = window.XTRAS, S = window.SMART;
  if (!X) return;

  // ---------- Settings you may want to change ----------
  const PER_PAGE = 9;                                 // 3 x 3
  const FOOTER = "The Deal";                          // small text at the bottom of every page

  const $ = id => document.getElementById(id);
  const nz = v => Number(String(v == null ? "" : v).replace(/,/g, "")) || 0;
  const aed = n => "AED " + n.toLocaleString("en-AE", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

  /* ---------- 1. ticked items (kept when you search again or change page) ---------- */
  // One card per style + colour (VPN), so ticking two sizes of the same shoe does not make two cards.
  const picked = new Map();                           // key -> {p: product id, bc: barcode, v: vpn}
  const myPhotos = new Map();                         // key -> photo you added yourself (until the page is closed)
  const AREAS = ["resultArea", "analyzeResult", "rpResult"];
  const ROW = ".kw-item[data-s],.kw-item[data-i],.select-match[data-i],.rp-head[data-i]";
  const keyOf = x => x.vpn ? "v:" + x.vpn : "p:" + x.productId + "|" + x.barcode;
  function rowItem(b) {                               // which item does this row show?
    if (b.dataset.s != null) { const a = S && S.current && S.current(), g = a && a.flat[+b.dataset.s]; return g && g.rep; }
    const n = +b.dataset.i;
    if (b.closest("#analyzeResult")) return analyzeRows[n] && analyzeRows[n].item;
    if (b.matches(".select-match")) return findProduct($("searchInput").value)[n];
    const small = b.querySelector("small"), t = small ? small.textContent.trim() : "";
    if (b.matches(".rp-head")) { const m = t.match(/VPN\s+(.+)$/); return m && X.byVpn(m[1].trim())[0]; }
    const id = t.split(" • ").pop();                  // keyword search: "BRAND • product id"
    return inventory.find(i => i.productId === id);
  }
  function setPick(x, on) {
    if (on) picked.set(keyOf(x), { p: x.productId, bc: x.barcode, v: x.vpn || "" }); else picked.delete(keyOf(x));
  }
  const rowsIn = root => [...root.querySelectorAll(ROW)].map(b => ({ b, x: rowItem(b) })).filter(r => r.x);

  function paintArea(root) {
    const list = rowsIn(root);
    let on = 0;
    list.forEach(({ b, x }) => {
      let c = b.querySelector(".ct-ck");
      if (!c) {
        c = document.createElement("span");
        c.className = "ct-ck"; c.tabIndex = 0;
        c.setAttribute("role", "checkbox"); c.setAttribute("aria-label", "Add to catalog");
        b.classList.add("ct-row1");
      }
      if (b.firstChild !== c) b.insertBefore(c, b.firstChild);      // always first, before the photo
      const is = picked.has(keyOf(x)); if (is) on++;
      c.setAttribute("aria-checked", is); b.classList.toggle("ct-on", is);
    });
    const head = root.querySelector(".result-head");
    if (list.length > 1 && head) {
      let a = head.querySelector(".ct-all");
      if (!a) { a = document.createElement("button"); a.type = "button"; a.className = "secondary ct-all"; head.appendChild(a); }
      const t = on === list.length ? `Untick these ${list.length}` : `Tick all ${list.length} shown`;
      if (a.textContent !== t) a.textContent = t;
    }
    const share = root.querySelector(".result-card .x-share"), card = share && share.closest(".result-card");
    if (card && card.__x) {                           // the big item card
      let a = card.querySelector(".ct-add");
      if (!a) { a = document.createElement("button"); a.type = "button"; a.className = "x-link ct-add"; share.insertAdjacentElement("afterend", a); }
      const t = picked.has(keyOf(card.__x)) ? "✓ In catalog (tap to remove)" : "＋ Add to catalog";
      if (a.textContent !== t) a.textContent = t;
    }
  }
  function paint() {
    AREAS.forEach(id => { const r = $(id); if (r) try { paintArea(r); } catch (e) { console.error("catalog.js:", e); } });
    $("ct-bar").style.display = picked.size ? "flex" : "none";
    $("ct-make").textContent = `Make catalog (${picked.size})`;
  }

  /* ---------- 2. what one card says ---------- */
  function build(key, e) {
    const same = i => i.productId === e.p && i.barcode === e.bc;
    const family = !e.v ? inventory.filter(same) : inventory.filter(i => i.vpn === e.v);
    if (!family.length) return null;                  // no longer in today's file
    const stocked = family.filter(i => nz(i.closingSoh) > 0), use = stocked.length ? stocked : family;
    const x = use.find(same) || use[0];
    const prices = use.map(i => { const p = X.promoFor(i), r = nz(i.retailPrice); return p && p.fin > 0 ? { now: p.fin, was: p.orig, pct: p.pct, retail: r } : { now: r, was: 0, pct: 0, retail: r }; });
    const low = prices.reduce((a, b) => b.now < a.now ? b : a);
    const notes = [];
    if (prices.some(p => p.was > 0 && p.retail > 0 && Math.abs(p.was - p.retail) > 0.5)) notes.push(`stock file says ${aed(low.retail)}, discount file says ${aed(low.was)}`);
    if (!low.now) notes.push("no price");
    if (!stocked.length) notes.push("not in stock");
    const d = clean(x.description).split(":");
    return { key, x, notes, brand: clean(x.brand), name: (d.length > 2 ? d.slice(2).join(":") : d.join(":")).trim(), code: x.vpn || x.productId,
      now: low.now, was: low.was, pct: low.pct, retail: Math.min(...prices.map(p => p.retail)),
      from: new Set(prices.map(p => p.now)).size > 1, fromRetail: new Set(prices.map(p => p.retail)).size > 1 };
  }
  function priceHtml(c) {
    const mode = $("ct-price").value;
    if (mode === "none") return "";
    const now = mode === "retail" ? c.retail : c.now, from = mode === "retail" ? c.fromRetail : c.from;
    if (!now) return "";
    const cut = mode === "both" && c.was > c.now;
    return `<div class="ct-pr">${from ? "<i>From</i> " : ""}<b class="${cut ? "red" : ""}">${aed(now)}</b>${cut ? ` <s>${aed(c.was)}</s><em>${esc(c.pct)}% OFF</em>` : ""}</div>`;
  }
  function photoHtml(c) {
    const mine = myPhotos.get(c.key), l = mine ? [mine] : X.cands(c.x, true);
    return `<div class="x-ph ct-ph${l.length ? "" : " no"}">${l.length ? `<img alt="" referrerpolicy="no-referrer" src="${esc(l[0])}" data-c="${esc(JSON.stringify(l.slice(1)))}">` : ""}</div>`;
  }
  function cardHtml(c) {
    const q = "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(c.brand + " " + c.code);
    return `<div class="ct-card" data-k="${esc(c.key)}">${photoHtml(c)}
      <button type="button" class="ct-x" title="Remove" aria-label="Remove ${esc(c.name)}">✕</button>
      <div class="ct-fix"><a href="${esc(q)}" target="_blank" rel="noopener">Search Google</a><label>Add photo<input type="file" accept="image/*"></label></div>
      ${priceHtml(c)}
      <div class="ct-nm">${esc([c.brand, c.name].filter(Boolean).join(" "))}</div>
      ${$("ct-code").checked ? `<div class="ct-sm">${esc(c.code)}</div>` : ""}</div>`;
  }

  /* ---------- 3. the catalog screen ---------- */
  let cards = [], oldTitle = "", oldFocus = null;
  function draw() {
    cards = [...picked].map(([k, e]) => build(k, e)).filter(Boolean);
    const title = clean($("ct-title").value), pages = [];
    for (let i = 0; i < cards.length; i += PER_PAGE) pages.push(cards.slice(i, i + PER_PAGE));
    $("ct-pages").innerHTML = pages.map((p, n) => `<section class="ct-page"><header>${esc(title)}</header><div class="ct-grid">${p.map(cardHtml).join("")}</div>
      <footer><span>${esc(FOOTER)}</span><span>${n + 1} / ${pages.length}</span></footer></section>`).join("") || `<p class="ct-empty">No items left. Close this and tick some items.</p>`;
    document.title = (title || "The Deal") + " catalog";          // becomes the name of the PDF
    status();
  }
  function status() {                                 // things to check before sending it to a customer
    const out = [], gone = picked.size - cards.length;
    const bad = document.querySelectorAll("#ct-pages .ct-ph.no").length;
    if (bad) out.push(`${bad} without a photo: add one, or remove the item.`);
    if (gone) out.push(`${gone} ticked item${gone > 1 ? "s are" : " is"} not in today's stock file and left out.`);
    cards.filter(c => c.notes.length).forEach(c => out.push(`Check ${c.code}: ${c.notes.join("; ")}.`));
    $("ct-note").innerHTML = out.map(t => `<div>⚠ ${esc(t)}</div>`).join("");
    $("ct-count").textContent = `${cards.length} item${cards.length === 1 ? "" : "s"} • ${Math.ceil(cards.length / PER_PAGE)} page${cards.length > PER_PAGE ? "s" : ""}`;
    $("ct-print").disabled = !cards.length;
  }
  function open() {
    oldTitle = document.title; oldFocus = document.activeElement;
    const brands = new Set([...picked].map(([k, e]) => build(k, e)).filter(Boolean).map(c => c.brand));
    $("ct-title").value = brands.size === 1 ? [...brands][0] : "The Deal";
    $("ct").style.display = "block"; document.body.style.overflow = "hidden";
    draw(); $("ct").scrollTop = 0; $("ct-close").focus();
  }
  function close() {
    $("ct").style.display = "none"; document.body.style.overflow = ""; document.title = oldTitle;
    paint(); if (oldFocus && oldFocus.isConnected) oldFocus.focus();
  }
  const waiting = () => [...document.querySelectorAll("#ct-pages .ct-ph:not(.no) img")].filter(i => !(i.complete && i.naturalWidth > 0));
  async function print() {
    const b = $("ct-print"), end = Date.now() + 15000;
    b.disabled = true; b.textContent = "Loading photos...";
    while (waiting().length && Date.now() < end) await new Promise(r => setTimeout(r, 150));
    b.disabled = false; b.textContent = "Save as PDF";
    const late = waiting().length;
    status();
    if (late && !window.confirm(`${late} photo${late > 1 ? "s have" : " has"} not loaded yet. Continue anyway?`)) return;
    window.print();
  }

  /* ---------- 4. put it on the page ---------- */
  const st = document.createElement("style");
  st.textContent = `
.ct-row1{display:flex!important;align-items:center;gap:14px}.ct-row1 .kw-main{flex:1;min-width:0;text-align:left}.ct-row1 .x-th{margin-right:0}
.rp-head.ct-row1{flex-wrap:wrap;gap:4px 12px}.rp-head.ct-row1 strong{flex:1}.rp-head.ct-row1 small{flex-basis:100%}
.ct-ck{flex:0 0 28px;width:28px;height:28px;border:2px solid #98a2b3;border-radius:8px;background:#fff;position:relative;cursor:pointer}
.ct-ck:before{content:"";position:absolute;inset:-14px -8px}
.ct-ck[aria-checked=true]{background:#111827;border-color:#111827}
.ct-ck[aria-checked=true]:after{content:"";position:absolute;left:8px;top:3px;width:6px;height:12px;border:solid #fff;border-width:0 3px 3px 0;transform:rotate(45deg)}
.kw-item.ct-on{border-color:#111827;background:#f9fafb}
@media(max-width:720px){.kw-item.ct-row1{gap:8px;padding:10px 8px}}
.ct-all{margin-top:14px}.ct-add{cursor:pointer;font-family:inherit;font-weight:600}
.toast{pointer-events:none}
#ct-bar{display:none;position:fixed;right:22px;bottom:22px;z-index:45;gap:8px;box-shadow:0 8px 30px rgba(0,0,0,.25);border-radius:14px;padding:8px;background:#fff}
#ct{display:none;position:fixed;inset:0;z-index:200;background:#e4e7ec;overflow:auto;-webkit-overflow-scrolling:touch}
#ct .ct-top{background:#fff;border-bottom:1px solid #e5e7eb;padding:14px 18px}
#ct .ct-in{max-width:794px;margin:auto}
#ct .ct-row{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin-bottom:10px;font-size:14px}
#ct .ct-row label{display:flex;align-items:center;gap:7px}#ct .ct-row input[type=checkbox]{width:18px;height:18px;accent-color:#111827}
#ct-title,#ct-price{border:1px solid #d1d5db;border-radius:10px;padding:10px 12px;font:inherit;font-size:16px;background:#fff;color:#111827;min-width:0}#ct-title{flex:1}
#ct-count{margin-right:auto;font-weight:700}#ct-print:disabled{opacity:.5}
#ct-note{font-size:13px;color:#93370d}#ct .ct-empty{text-align:center;padding:40px}
.ct-page{--u:1cqw;container-type:inline-size;background:#fff;color:#111827;width:min(794px,calc(100% - 20px));aspect-ratio:210/297;margin:16px auto;padding:min(24px,3vw);display:flex;flex-direction:column}
.ct-page header{font-size:calc(var(--u)*3.4);font-weight:800;text-align:center;height:calc(var(--u)*6);letter-spacing:.04em;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.ct-page footer{display:flex;justify-content:space-between;font-size:calc(var(--u)*1.5);color:#6b7280;padding-top:calc(var(--u)*1)}
.ct-grid{flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));gap:calc(var(--u)*1.6)}
.ct-card{position:relative;display:flex;flex-direction:column;min-height:0;overflow:hidden;border:1px solid #e5e7eb;border-radius:calc(var(--u)*1);padding:calc(var(--u)*1)}
.ct-card .ct-ph{flex:1;min-height:0;border:0;border-radius:0;margin-bottom:calc(var(--u)*.8)}.ct-card .ct-ph img{min-height:0}
.ct-pr{font-size:calc(var(--u)*1.7);line-height:1.25;white-space:nowrap}.ct-pr b{font-size:calc(var(--u)*2.5)}.ct-pr b.red{color:#b42318}.ct-pr i{font-style:normal}
.ct-pr s{color:#6b7280}.ct-pr em{float:right;font-style:normal;font-weight:700;color:#b42318;font-size:calc(var(--u)*1.5);line-height:calc(var(--u)*3)}
.ct-nm{font-size:calc(var(--u)*1.7);font-weight:700;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ct-sm{font-size:calc(var(--u)*1.5);line-height:1.35;color:#475467;overflow-wrap:anywhere}
.ct-x{position:absolute;right:4px;top:4px;width:30px;height:30px;border:0;border-radius:50%;background:rgba(17,24,39,.75);color:#fff;font-size:14px;cursor:pointer;z-index:2;padding:0}
.ct-fix{display:none;position:absolute;left:4px;right:4px;top:38px;flex-direction:column;gap:6px;font-size:12px;text-align:center}
.ct-ph.no~.ct-fix{display:flex}.ct-fix a,.ct-fix label{padding:8px 4px;border:1px solid #d0d5dd;border-radius:8px;background:#fff;color:#175cd3;cursor:pointer;text-decoration:none}.ct-fix input{display:none}
@page{size:A4 portrait;margin:8mm}
@media print{
 body.ct-printing{background:#fff!important;overflow:visible!important}
 body.ct-printing>*:not(#ct){display:none!important}
 body.ct-printing #ct{position:static;overflow:visible;background:#fff}
 body.ct-printing #ct .ct-top,body.ct-printing .ct-x,body.ct-printing .ct-fix{display:none!important}
 body.ct-printing .ct-page{--u:1.94mm;container-type:normal;width:auto;aspect-ratio:auto;margin:0;padding:0;display:block;break-after:page;break-inside:avoid}
 body.ct-printing .ct-page:last-child{break-after:auto}
 body.ct-printing .ct-grid{grid-template-rows:none;grid-auto-rows:79mm;gap:3mm}
 body.ct-printing .ct-card{break-inside:avoid}
 body.ct-printing *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;
  document.head.appendChild(st);

  document.body.insertAdjacentHTML("beforeend", `<div id="ct-bar"><button type="button" class="secondary" id="ct-clear">Clear</button><button type="button" class="primary" id="ct-make">Make catalog</button></div>
    <div id="ct" role="dialog" aria-modal="true" aria-label="Catalog"><div class="ct-top"><div class="ct-in">
      <div class="ct-row"><span id="ct-count"></span><button type="button" class="secondary" id="ct-close">Close</button><button type="button" class="primary" id="ct-print">Save as PDF</button></div>
      <div class="ct-row"><input id="ct-title" type="text" aria-label="Catalog title" placeholder="Catalog title">
        <select id="ct-price" aria-label="Prices"><option value="both">Final + old price</option><option value="now">Final price only</option><option value="retail">Retail price only</option><option value="none">No prices</option></select></div>
      <div class="ct-row"><label><input type="checkbox" id="ct-code" checked>Item code</label></div>
      <div id="ct-note" role="status"></div></div></div><div id="ct-pages"></div></div>`);

  function tick(e) {
    const c = e.target.closest && e.target.closest(".ct-ck"); if (!c) return;
    if (e.type === "keydown" && e.key !== " " && e.key !== "Enter") return;
    e.preventDefault(); e.stopPropagation();          // ticking must not open the item
    const x = rowItem(c.closest(".ct-row1")); if (!x) return;
    setPick(x, !picked.has(keyOf(x))); paint();
  }
  // Draw straight after every change of a list (no waiting for the next screen refresh)
  const watch = new MutationObserver(paint);
  AREAS.forEach(id => {
    const root = $(id); if (!root) return;
    root.addEventListener("click", tick, true);
    root.addEventListener("keydown", tick, true);
    root.addEventListener("click", e => {
      if (e.target.closest(".ct-all")) {
        const l = rowsIn(root).map(r => r.x), all = l.every(x => picked.has(keyOf(x)));
        l.forEach(x => setPick(x, !all)); paint();
      } else if (e.target.closest(".ct-add")) {
        const x = e.target.closest(".result-card").__x;
        setPick(x, !picked.has(keyOf(x))); paint();
      }
    });
    watch.observe(root, { childList: true, subtree: true });
  });

  $("ct-make").onclick = open;
  $("ct-clear").onclick = () => { picked.clear(); paint(); };
  $("ct-close").onclick = close;
  $("ct-print").onclick = print;
  $("ct-title").oninput = () => { const t = clean($("ct-title").value); document.querySelectorAll(".ct-page header").forEach(h => { h.textContent = t; }); document.title = (t || "The Deal") + " catalog"; };
  ["ct-price", "ct-code"].forEach(i => { $(i).onchange = draw; });
  $("ct-pages").addEventListener("click", e => {
    const b = e.target.closest(".ct-x"); if (!b) return;
    picked.delete(b.closest(".ct-card").dataset.k); draw();
  });
  $("ct-pages").addEventListener("change", e => {     // "Add photo"
    const f = e.target.files && e.target.files[0]; if (!f) return;
    myPhotos.set(e.target.closest(".ct-card").dataset.k, URL.createObjectURL(f)); draw();
  });
  new MutationObserver(() => status()).observe($("ct-pages"), { attributes: true, attributeFilter: ["class"], subtree: true });   // a photo failed
  document.addEventListener("keydown", e => { if (e.key === "Escape" && $("ct").style.display === "block") close(); });
  window.addEventListener("beforeprint", () => document.body.classList.toggle("ct-printing", $("ct").style.display === "block"));
  window.addEventListener("afterprint", () => document.body.classList.remove("ct-printing"));
  paint();
  window.XCATALOG = { picked, build, open, close };
})();
