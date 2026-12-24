/* checklist.js - turns the answers of the question box into a walk-around checklist:
   1) on the shop floor: tap "On display" or "Not on display" for each item,
   2) in the stockroom: for items that were not on display, tap "Found in stockroom" or "Not found".
   Each row shows the photo, description, barcode, system stock and fixture. Progress is kept on this phone.
   Load AFTER app.js, extras.js and smart.js. */
(function () {
  "use strict";
  const X = window.XTRAS;
  if (!X) return;
  const $ = id => document.getElementById(id);
  const KEY = "xChecklistV1", MAXN = 150;
  const nz = v => Number(String(v == null ? "" : v).replace(/,/g, "")) || 0;
  const ST = { NEW: 0, DISP: 1, ROOM: 2, FOUND: 3, GONE: 4 };      // 2 = "not on display, check the stockroom"
  let list = null, tab = "todo";
  try { list = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { list = null; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { } };

  function live(e) {                                  // today's data for a saved entry
    const items = e.bi ? inventory.filter(i => i.productId === e.p) : (e.v ? inventory.filter(i => i.vpn === e.v) : inventory.filter(i => i.productId === e.p));
    items.sort((a, b) => nz(b.closingSoh) - nz(a.closingSoh));
    return { x: items[0], items };
  }
  const counts = () => { const c = [0, 0, 0, 0, 0]; list.items.forEach(i => c[i.st]++); return c; };
  const visible = e => tab === "all" || (tab === "todo" && e.st === ST.NEW) || (tab === "stock" && e.st === ST.ROOM) || (tab === "done" && (e.st === ST.DISP || e.st === ST.FOUND || e.st === ST.GONE));
  const rawDesc = e => { const L = live(e); return L.x ? clean(L.x.description) : e.d; };
  const title = e => { const d = rawDesc(e); return d.split(":")[2] || d; };           // "ADS.CBWHGO:7:GAZELLE" -> "GAZELLE"
  const codeOf = e => { const d = rawDesc(e); return d.split(":").length > 2 ? d.split(":")[0] : ""; };
  const code = e => { const L = live(e); return L.x ? clean(L.x.barcode) : e.bc; };
  const brandOf = e => { const L = live(e); return L.x ? clean(L.x.brand) : e.b; };

  const css = document.createElement("style");
  css.textContent = `.ck-bar{height:8px;background:#e4e7ec;border-radius:6px;margin:8px 0;overflow:hidden}.ck-bar i{display:block;height:100%;background:#12b76a}
.ck-row{display:flex;flex-wrap:wrap;gap:10px;padding:10px;margin:8px 0;border:1px solid #d0d5dd;border-radius:12px;background:#fff;color:#111}
.ck-row .x-th{flex:0 0 76px;width:76px;height:96px;margin:0}.ck-main{flex:1;min-width:0}.ck-main strong{display:block;cursor:pointer}
.ck-bc{font-family:ui-monospace,Menlo,monospace;font-size:17px;font-weight:700;letter-spacing:.5px;margin:3px 0}.ck-sm{font-size:12.5px;color:#475467;display:block}
.ck-acts{display:flex;gap:8px;width:100%}.ck-acts button{flex:1;min-height:46px;border-radius:10px;border:1px solid #d0d5dd;background:#fff;font:inherit;font-weight:600;cursor:pointer;color:#111}
.ck-acts .g{background:#d1fadf;border-color:#6ce9a6;color:#05603a}.ck-acts .a{background:#fef0c7;border-color:#fec84b;color:#93370d}.ck-acts .b{background:#d1e9ff;border-color:#84caff;color:#175cd3}.ck-acts .r{background:#fee4e2;border-color:#fda29b;color:#b42318}
.ck-badge{font-weight:700;padding:4px 10px;border-radius:999px;font-size:13px}.ck-badge.s1,.ck-badge.s3{background:#d1fadf;color:#05603a}.ck-badge.s2{background:#fef0c7;color:#93370d}.ck-badge.s4{background:#fee4e2;color:#b42318}
.ck-top{display:flex;justify-content:space-between;align-items:center;width:100%}`;
  document.head.appendChild(css);

  function rowHtml(e, i) {
    const L = live(e), x = L.x, units = L.items.reduce((n, r) => n + Math.max(nz(r.closingSoh), 0), 0);
    const fx = x ? (e.bi ? X.ownFx(x) : X.fixStyle(x)) : [], pr = x && X.promoFor(x);
    const sizes = x ? (e.bi ? "Size " + (clean(sizeOf(x)) || "-") : "Sizes: " + (L.items.filter(r => nz(r.closingSoh) > 0).map(r => clean(sizeOf(r)) || "-").join(", ") || "none in stock")) : "";
    const b = (a, cls, t) => `<button class="${cls}" data-a="${a}" data-i="${i}">${t}</button>`;
    const acts = e.st === ST.NEW ? b("disp", "g", "✔ On display") + b("nodisp", "a", "✖ Not on display")
      : e.st === ST.ROOM ? b("found", "b", "📦 Found in stockroom") + b("gone", "r", "❌ Not found")
      : b("undo", "", "↩ Undo");
    const badge = { 1: "On display", 2: "Check stockroom", 3: "In stockroom", 4: "NOT FOUND" }[e.st];
    return `<div class="ck-row" data-i="${i}">${x ? X.photo(x, "x-th") : ""}<div class="ck-main"><strong class="ck-open" data-i="${i}">${esc(title(e))}</strong>
      <span class="ck-sm">${esc(brandOf(e))}${codeOf(e) ? " • " + esc(codeOf(e)) : ""}${sizes ? " • " + esc(sizes) : ""}</span><div class="ck-bc">${esc(code(e))}</div>
      <span class="ck-sm">System stock ${units}${fx.length ? " • Fixture " + esc(fx.join(", ")) : ""}${pr ? " • Extra " + pr.pct + "% OFF" + (pr.fin > 0 ? " " + money(pr.fin) : "") : ""}</span></div>
      ${badge ? `<div class="ck-top"><span class="ck-badge s${e.st}">${badge}</span></div>` : ""}<div class="ck-acts">${acts}</div></div>`;
  }
  function headHtml() {
    const c = counts(), n = list.items.length, done = c[1] + c[3] + c[4];
    const tabs = [["todo", "To check", c[0]], ["stock", "Stockroom", c[2]], ["done", "Done", done], ["all", "All", n]];
    return `<h2>☑ ${esc(list.name)}</h2><p>${n} items • on display ${c[1]} • in stockroom ${c[3]} • not found ${c[4]}${list.cut ? ` • first ${n} of ${list.cut}` : ""}</p>
      <div class="ck-bar"><i style="width:${n ? Math.round(done * 100 / n) : 0}%"></i></div>
      <div class="x-tools">${tabs.map(([k, l, v]) => `<span class="x-chip x-tool ck-tab${tab === k ? " on" : ""}" data-tab="${k}">${l} (${v})</span>`).join("")}</div>`;
  }
  function listHtml() {
    const rows = list.items.map((e, i) => visible(e) ? rowHtml(e, i) : "").join("");
    return rows || `<p class="hint" style="margin:12px 0">${tab === "todo" ? "Nothing left to check on the floor." : tab === "stock" ? "Nothing waiting for the stockroom." : "Nothing here yet."}</p>`;
  }
  function openBtn() {
    const b = $("ck-open"); if (!b) return;
    if (!list) { b.textContent = "☑ My checklist"; return; }
    const c = counts(); b.textContent = `☑ My checklist (${c[1] + c[3] + c[4]}/${list.items.length})`;
  }
  function show() {
    const area = $("resultArea"); if (!area) return;
    if (!list || !list.items.length) { area.innerHTML = `<div class="result-card"><div class="result-head"><h2>No checklist yet</h2><p>Ask a question in the question box, then tap ✅ Make checklist under the results.</p></div></div>`; return; }
    area.innerHTML = `<div class="result-card"><div class="result-head" id="ck-head">${headHtml()}</div><div class="details" id="ck-list">${listHtml()}</div>
      <div class="pf-acts"><button class="secondary" id="ck-copy">Copy report</button> <button class="secondary" id="ck-wa">Send on WhatsApp</button> <button class="secondary" id="ck-new">Clear checklist</button></div></div>`;
    openBtn(); area.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function create(ans, label) {
    if (list && list.items.some(i => i.st !== ST.NEW) && !window.confirm("Replace the checklist you are working on? Your ticks will be lost.")) return;
    const rows = ans.rows.slice(0, MAXN);
    list = { name: label || "Checklist", created: Date.now(), cut: ans.rows.length > MAXN ? ans.rows.length : 0,
      items: rows.map(g => ({ p: g.rep.productId, v: g.rep.vpn || "", bi: !!ans.byItem, st: ST.NEW, d: clean(g.rep.description), b: clean(g.rep.brand), bc: clean(g.rep.barcode) })) };
    tab = "todo"; save(); show();
  }
  function apply(i, a) {
    const e = list && list.items[i]; if (!e) return;
    const next = { disp: ST.DISP, nodisp: ST.ROOM, found: ST.FOUND, gone: ST.GONE, undo: { 1: 0, 2: 0, 3: 2, 4: 2 }[e.st] }[a];
    if (next == null) return;
    e.st = next; save(); openBtn();
    const c = counts();
    if (tab === "todo" && c[0] === 0 && c[2] > 0) { tab = "stock"; show(); if (typeof toast === "function") toast("Floor done. Now the stockroom."); return; }
    const head = $("ck-head"); if (head) head.innerHTML = headHtml();
    const row = document.querySelector('#ck-list [data-i="' + i + '"].ck-row');
    if (!row) { if ($("ck-list")) $("ck-list").innerHTML = listHtml(); return; }
    if (visible(e)) row.outerHTML = rowHtml(e, i); else { row.remove(); if (!document.querySelector("#ck-list .ck-row")) $("ck-list").innerHTML = listHtml(); }
  }
  function report() {
    const sec = (t, st) => { const r = list.items.filter(e => e.st === st); return r.length ? t + " (" + r.length + "):\n" + r.map(e => "- " + [brandOf(e), title(e)].filter(Boolean).join(" ") + " | " + code(e)).join("\n") : ""; };
    return ["Checklist: " + list.name + " - " + new Date(list.created).toLocaleDateString("en-GB"),
      sec("ON DISPLAY", ST.DISP), sec("FOUND IN STOCKROOM", ST.FOUND), sec("NOT FOUND", ST.GONE), sec("STILL TO CHECK IN STOCKROOM", ST.ROOM), sec("NOT CHECKED YET", ST.NEW)].filter(Boolean).join("\n\n");
  }
  function mount() {
    const card = document.querySelector(".scanner-card"); if (!card || $("ck-open")) return;
    card.insertAdjacentHTML("beforeend", `<div class="or"><span>CHECKLIST</span></div>
      <div class="search-row"><button class="secondary" id="ck-open" style="flex:1">☑ My checklist</button></div>
      <p class="hint">Ask a question above (for example "45% off bags"), then tap ✅ Make checklist under the results. Tick items on the floor first, then the stockroom.</p>`);
    openBtn();
    $("ck-open").onclick = show;
    $("resultArea").addEventListener("click", ev => {
      const t = ev.target, q = s => t.closest && t.closest(s);
      const btn = q(".ck-acts button[data-a]"); if (btn) { apply(+btn.dataset.i, btn.dataset.a); return; }
      const tb = q(".ck-tab[data-tab]"); if (tb && list) { tab = tb.dataset.tab; const h = $("ck-head"); if (h) h.innerHTML = headHtml(); $("ck-list").innerHTML = listHtml(); return; }
      const op = q(".ck-open[data-i]"); if (op && list) {
        const L = live(list.items[+op.dataset.i]); if (!L.x) return;
        showProduct(L.x);
        const rc = document.querySelector("#resultArea .result-card");
        if (rc) { const b = document.createElement("button"); b.className = "secondary kw-back"; b.textContent = "← Back to checklist"; b.addEventListener("click", show); rc.insertBefore(b, rc.firstChild); }
        return;
      }
      if (q("#ck-copy") && list) { const r = report(); if (navigator.clipboard) navigator.clipboard.writeText(r).then(() => { if (typeof toast === "function") toast("Report copied"); }).catch(() => { }); return; }
      if (q("#ck-wa") && list) { window.open("https://wa.me/?text=" + encodeURIComponent(report().slice(0, 1800)), "_blank", "noopener"); return; }
      if (q("#ck-new")) { if (window.confirm("Clear this checklist?")) { list = null; try { localStorage.removeItem(KEY); } catch (e) { } openBtn(); show(); } }
    });
  }
  window.XCHECK = { create, apply, report, state: () => list, setTab: t => { tab = t; } };
  mount();
})();
