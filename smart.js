/* smart.js - "Ask a question" box for the Scanner page. No AI, no internet: simple rules that turn
   e.g. "size 42 black under 300" or "top 10 cheapest footwear" into filters on your stock data.
   Load AFTER app.js, promo-data.js, fixture-data.js and extras.js. */
(function () {
  "use strict";
  const X = window.XTRAS;
  if (!X) return;
  const $ = id => document.getElementById(id);
  const nz = v => Number(String(v == null ? "" : v).replace(/,/g, "")) || 0;
  const STOP = new Set(("show me list find give get what which who do does we you i have has had got any some all the a an of for with in on at to from is are was be there " +
    "customer customers client wants want wanted need needs needed looking look please can could would my our your their it its this that these those and or but also items item " +
    "pieces piece products product styles style options option pair pairs one ones available than then if about by as how many much size sizes sz aed dhs dirham dirhams price priced " +
    "me us show-me whats got only just stock top best first").split(" "));
  const BSTOP = new Set(["united", "colors", "originals", "original", "sport", "sports", "group", "brands", "brand", "london", "paris", "milano", "italia", "company"]);
  const COLORS = { black: ["black", "blk", "noir", "nero", "negro"], white: ["white", "wht", "blanc", "bianco", "offwhite"], red: ["red", "rouge", "rosso"],
    blue: ["blue", "blu", "navy", "bleu", "denim"], green: ["green", "grn", "verde", "olive", "khaki"], grey: ["grey", "gray", "gry", "gris"],
    brown: ["brown", "brn", "tan", "camel", "cognac", "chocolate"], pink: ["pink", "rose", "fuchsia", "blush"], beige: ["beige", "cream", "ecru", "nude", "sand", "ivory"],
    yellow: ["yellow", "lemon", "mustard"], orange: ["orange", "coral"], purple: ["purple", "violet", "lilac", "plum"], gold: ["gold", "golden"], silver: ["silver", "slv"], multi: ["multi", "multicolor", "multicolour"] };
  const COLOR_OF = {}; Object.keys(COLORS).forEach(k => COLORS[k].forEach(w => { COLOR_OF[w] = k; }));
  const DEPT_SYN = [
    ["FOOTWEAR", ["shoes", "shoe", "footwear", "sneakers", "sneaker", "trainers", "trainer"], false],
    ["FOOTWEAR", ["sandals", "sandal", "boots", "boot", "loafers", "loafer", "slippers", "slipper", "slides", "heels", "flats"], true],
    ["LEATHER GOODS", ["bag", "bags", "handbag", "handbags", "luggage", "suitcase", "suitcases"], false],
    ["LEATHER GOODS", ["wallet", "wallets", "backpack", "backpacks"], true],
    ["FRAGRANCE", ["perfume", "perfumes", "fragrance", "fragrances", "cologne", "edt", "edp"], false],
    ["WATCH", ["watch", "watches"], false], ["EYE WEAR", ["sunglasses", "glasses", "eyewear", "shades"], false],
    ["APPAREL", ["clothes", "clothing", "apparel", "garments"], false], ["INTIMATE", ["underwear", "bra", "bras", "lingerie", "boxers", "briefs"], false]];
  const SIZE_RE = "(\\d+(?:\\.\\d+)?|xxs|xs|s|m|l|xl|xxl|xxxl|3xl|4xl|os|tu)";
  const NUM = "(\\d+(?:\\.\\d+)?)";
  const sing = w => (w.length > 4 && /[^s]s$/.test(w)) ? w.slice(0, -1) : w;

  /* ---------- 1. understand the question ---------- */
  function parse(q, ctx) {
    let s = " " + String(q || "").toLowerCase().replace(/[’']s\b/g, "s").replace(/[,;!?]/g, " ")
      .replace(/\bt[\s-]?shirts?\b|\btee shirts?\b/g, "t-shirt").replace(/\b(?:mens|man|male)\b/g, "men")
      .replace(/\b(?:womens|woman|ladies|lady|female)\b/g, "women").replace(/\s+/g, " ") + " ";
    const sp = { size: null, minP: null, maxP: null, disc: false, pct: null, promoOnly: false, stock: "in", brands: [], depts: [], colors: [], words: [], fixture: null, top: null, sort: null };
    const eat = (re, fn) => { s = s.replace(re, function () { fn.apply(null, arguments); return " "; }); };
    eat(new RegExp("\\b(?:top|first|best)\\s+(\\d{1,3})\\b"), (m, n) => { sp.top = +n; sp.topWord = /top|best/.test(m); });
    eat(new RegExp("\\b(\\d{1,3})\\s+(?=(?:cheapest|lowest|most|highest|biggest|best|top|expensive|selling|sold)\\b)"), (m, n) => { sp.top = +n; });
    eat(/\b(?:fixtures?|fix|fxt)\s*#?\s*(\d{1,5})\b/, (m, n) => { sp.fixture = n; });
    const SORTS = [[/\b(?:biggest|highest|best|largest|most)\s+(?:discount|saving|savings|promo|deal|offer)s?\b|\bbest (?:deals?|offers?)\b/, "disc"],
      [/\b(?:lowest|least|smallest|fewest)\s+stock\b/, "stockasc"], [/\b(?:highest|most|biggest|largest|plenty of)\s+stock\b|\bmost quantity\b/, "stockdesc"],
      [/\b(?:best[- ]?sell(?:er|ers|ing)|top[- ]?sell(?:er|ers|ing)|most sold|fast[- ]moving|selling well|popular)\b/, "sold"],
      [/\b(?:most expensive|highest price|priciest|expensive|premium|luxury)\b/, "pdesc"],
      [/\b(?:cheapest|cheap|lowest price|least expensive|lowest|affordable)\b/, "pasc"]];
    SORTS.forEach(([re, k]) => { if (re.test(s) && !sp.sort) sp.sort = k; s = s.replace(re, " "); });
    if (sp.top && sp.topWord && !sp.sort) sp.sort = "sold";
    if (sp.sort === "disc") sp.promoOnly = true;
    eat(/\b(?:after|with)\s+(?:the\s+)?(?:extra\s+)?(?:discount|promo)(?:ed)?(?:\s+price)?\b|\bdiscounted price\b|\bpromo price\b/, () => { sp.disc = true; });
    eat(/\b(\d{1,2})\s*%(?:\s*(?:off|discount|extra))?/, (m, n) => { sp.pct = +n; });
    eat(/\b(?:extra|promo|discount)\s+(\d{1,2})\b(?!\s*(?:aed|dhs))/, (m, n) => { sp.pct = +n; });
    eat(/\b(?:on\s+)?(?:extra\s+)?(?:discount(?:ed)?|promo(?:tion)?s?|offers?|on sale)\b/, () => { sp.promoOnly = true; });
    eat(/\b(?:out of stock|sold out|zero stock|no stock|not available|unavailable)\b/, () => { sp.stock = "out"; });
    eat(/\b(?:low stock|few left|almost (?:finished|sold out)|running low)\b/, () => { sp.stock = "low"; });
    eat(/\b(?:all stock|any stock|even out of stock|including out of stock|include out of stock|regardless of stock)\b/, () => { sp.stock = "all"; });
    eat(/\b(?:in stock|available now|availability|currently|right now|we have|got in)\b/, () => { });
    const setSize = (a, b) => { sp.size = b ? { min: parseFloat(a), max: parseFloat(b) } : { v: a.toUpperCase() }; };
    eat(new RegExp("\\b(?:sizes?|sz)\\s*[:#]?\\s*" + SIZE_RE + "\\b(?:\\s*(?:-|to)\\s*" + NUM + "\\b)?"), (m, a, b) => setSize(a, b && /^\d/.test(a) ? b : null));
    eat(new RegExp("\\b(?:eu|uk|us)\\s*" + NUM + "\\b"), (m, a) => setSize(a));
    eat(/\b(xxs|xs|xxxl|xxl|xl|3xl|4xl)\b/, (m, a) => { if (!sp.size) setSize(a); });
    eat(new RegExp("\\bbetween\\s+" + NUM + "\\s+(?:and|to)\\s+" + NUM + "\\b"), (m, a, b) => { sp.minP = +a; sp.maxP = +b; });
    eat(new RegExp("\\b" + NUM + "\\s*(?:-|to)\\s*" + NUM + "\\s*(?:aed|dhs|dirhams?)\\b"), (m, a, b) => { sp.minP = +a; sp.maxP = +b; });
    eat(new RegExp("(?:\\b(?:under|below|less than|lower than|cheaper than|up to|upto|max(?:imum)?|within|budget(?: of)?|not more than)|<=?)\\s*(?:aed|dhs)?\\s*" + NUM + "\\b"), (m, a) => { sp.maxP = +a; });
    eat(new RegExp("(?:\\b(?:over|above|more than|greater than|higher than|at least|min(?:imum)?|starting from|from)|>=?)\\s*(?:aed|dhs)?\\s*" + NUM + "\\b"), (m, a) => { sp.minP = +a; });
    eat(new RegExp("\\b(?:around|about|approx(?:imately)?|near)\\s*(?:aed|dhs)?\\s*" + NUM + "\\b"), (m, a) => { sp.minP = Math.round(a * 0.8); sp.maxP = Math.round(a * 1.2); });
    eat(new RegExp("\\b(?:aed|dhs)\\s*" + NUM + "\\b|\\b" + NUM + "\\s*(?:aed|dhs|dirhams?)\\b"), (m, a, b) => { if (sp.maxP == null) sp.maxP = +(a || b); });
    if (ctx) {
      ctx.brands.forEach((toks, b) => {
        if (s.includes(" " + b + " ")) { sp.brands.push(b); s = s.replace(" " + b + " ", " "); return; }
        const t = toks.find(w => s.includes(" " + w + " "));
        if (t) { sp.brands.push(b); s = s.replace(" " + t + " ", " "); }
      });
      ctx.depts.forEach(d => { const dl = d.toLowerCase(); if (dl.length >= 5 && s.includes(" " + dl + " ")) { sp.depts.push(d); s = s.replace(" " + dl + " ", " "); } });
    }
    DEPT_SYN.forEach(([dept, ws, asWord]) => ws.forEach(w => {
      if (s.includes(" " + w + " ")) { if (!sp.depts.includes(dept)) sp.depts.push(dept); if (asWord) sp.words.push(sing(w)); s = s.split(" " + w + " ").join(" "); }
    }));
    s.split(" ").filter(Boolean).forEach(t => {
      if (COLOR_OF[t]) { if (!sp.colors.includes(COLOR_OF[t])) sp.colors.push(COLOR_OF[t]); return; }
      if (/^\d+$/.test(t)) {                               // bare number
        if (!sp.size && +t >= 30 && +t <= 52) sp.size = { v: t };
        else if (t.length >= 4) sp.words.push(t);
        return;
      }
      if (STOP.has(t) || t.length < 2) return;
      const w = sing(t); if (!sp.words.includes(w)) sp.words.push(w);
    });
    return sp;
  }

  /* ---------- 2. find the items ---------- */
  const tokens = str => String(str).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  function sizeOk(sz, item) {
    const v = clean(sizeOf(item)).toUpperCase(); if (!v) return false;
    if (sz.v != null) return v === sz.v || (/^[\d.]+$/.test(v) && /^[\d.]+$/.test(sz.v) && parseFloat(v) === parseFloat(sz.v));
    const a = parseFloat(v); return /^[\d.]+$/.test(v) && a >= sz.min && a <= sz.max;
  }
  function colorOk(list, x) {
    const tk = tokens(x.description + " " + x.vpn);
    return list.every(c => COLORS[c].some(w => tk.some(t => t === w || (w.length >= 5 && t.includes(w)))));
  }
  function wordOk(w, hay, tk) { return w.length <= 4 ? tk.includes(w) : hay.includes(w); }
  function matches(sp, inv) {
    const out = [];
    inv.forEach(x => {
      if (isNonSale(x)) return;
      const soh = nz(x.closingSoh);
      if (sp.stock === "in" && soh <= 0) return;
      if (sp.stock === "low" && !(soh >= 1 && soh <= 2)) return;
      if (sp.stock === "out" && soh > 0) return;
      if (sp.size && !sizeOk(sp.size, x)) return;
      const pr = X.promoFor(x), retail = nz(x.retailPrice), eff = sp.disc && pr ? pr.fin : retail;
      if (sp.minP != null && eff < sp.minP) return;
      if (sp.maxP != null && eff > sp.maxP) return;
      if (sp.pct != null && !(pr && pr.pct === sp.pct)) return;
      if (sp.promoOnly && !pr) return;
      if (sp.brands.length && !sp.brands.includes(clean(x.brand).toLowerCase())) return;
      if (sp.depts.length && !sp.depts.some(d => clean(x.department).toUpperCase().includes(d))) return;
      if (sp.fixture != null) { const f = X.fixFor(x); if (!f || !f.fx.includes(String(sp.fixture))) return; }
      if (sp.colors.length && !colorOk(sp.colors, x)) return;
      if (sp.words.length) {
        const hay = (x.description + " " + x.brand + " " + x.vpn + " " + x.department + " " + (x.zone || "")).toLowerCase(), tk = tokens(hay);
        if (!sp.words.every(w => wordOk(w, hay, tk))) return;
      }
      out.push(x);
    });
    return out;
  }
  function answer(sp, inv) {
    const items = matches(sp, inv), byItem = !!(sp.size || sp.fixture != null);
    const rows = [];
    if (byItem) items.forEach(x => rows.push({ rep: x, items: [x] }));
    else { const m = new Map(); items.forEach(x => { const k = x.vpn || x.productId; if (!m.has(k)) m.set(k, { rep: x, items: [] }); m.get(k).items.push(x); }); m.forEach(g => rows.push(g)); }
    rows.forEach(g => {
      g.items.sort((a, b) => nz(b.closingSoh) - nz(a.closingSoh)); g.rep = g.items[0];
      g.stock = g.items.reduce((n, x) => n + Math.max(nz(x.closingSoh), 0), 0); g.sold = g.items.reduce((n, x) => n + nz(x.sold), 0);
      const pr = X.promoFor(g.rep); g.pct = pr ? pr.pct : 0; g.save = pr ? pr.orig - pr.fin : 0;
      g.price = Math.min.apply(null, g.items.map(x => { const p = X.promoFor(x); return sp.disc && p ? p.fin : nz(x.retailPrice); }));
    });
    const k = sp.sort || (sp.top ? "sold" : "stockdesc");
    const by = { pasc: (a, b) => a.price - b.price, pdesc: (a, b) => b.price - a.price, sold: (a, b) => b.sold - a.sold || b.stock - a.stock,
      stockdesc: (a, b) => b.stock - a.stock, stockasc: (a, b) => a.stock - b.stock, disc: (a, b) => b.pct - a.pct || b.save - a.save }[k];
    rows.sort((a, b) => by(a, b) || String(a.rep.description).localeCompare(b.rep.description));
    return { rows, byItem, units: rows.reduce((n, g) => n + g.stock, 0) };
  }

  /* ---------- 3. show it ---------- */
  const SORT_LABEL = { pasc: "Cheapest first", pdesc: "Most expensive first", sold: "Most sold first", stockdesc: "Most stock first", stockasc: "Least stock first", disc: "Biggest discount first" };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  function chips(sp) {
    const c = [], m = n => "AED " + n;
    if (sp.size) c.push(["size", "", sp.size.v != null ? "Size " + sp.size.v : "Size " + sp.size.min + "–" + sp.size.max]);
    if (sp.minP != null || sp.maxP != null) c.push(["price", "", (sp.minP != null && sp.maxP != null ? m(sp.minP) + "–" + sp.maxP : sp.maxP != null ? "Under " + m(sp.maxP) : "Over " + m(sp.minP)) + (sp.disc ? " (after discount)" : "")]);
    if (sp.pct != null) c.push(["pct", "", "Extra " + sp.pct + "% off"]); else if (sp.promoOnly) c.push(["promo", "", "Has extra discount"]);
    if (sp.stock !== "all") c.push(["stock", "", { in: "In stock", low: "Low stock (1–2)", out: "Out of stock" }[sp.stock]]);
    sp.brands.forEach(b => c.push(["brand", b, "Brand: " + b.toUpperCase()]));
    sp.depts.forEach(d => c.push(["dept", d, cap(d)]));
    sp.colors.forEach(v => c.push(["color", v, "Colour: " + v]));
    sp.words.forEach(w => c.push(["word", w, "Word: " + w]));
    if (sp.fixture != null) c.push(["fixture", "", "Fixture " + sp.fixture]);
    if (sp.sort) c.push(["sort", "", SORT_LABEL[sp.sort]]);
    if (sp.top) c.push(["top", "", "Top " + sp.top]);
    return c;
  }
  function drop(sp, k, v) {
    if (k === "size") sp.size = null; else if (k === "price") { sp.minP = sp.maxP = null; sp.disc = false; } else if (k === "pct") sp.pct = null;
    else if (k === "promo") sp.promoOnly = false; else if (k === "stock") sp.stock = "all";
    else if (k === "brand") sp.brands = sp.brands.filter(b => b !== v); else if (k === "dept") sp.depts = sp.depts.filter(d => d !== v);
    else if (k === "color") sp.colors = sp.colors.filter(c => c !== v); else if (k === "word") sp.words = sp.words.filter(w => w !== v);
    else if (k === "fixture") sp.fixture = null; else if (k === "sort") sp.sort = null; else if (k === "top") sp.top = null;
  }
  let spec = null, ans = null, limit = 30, ctxSrc = null, ctx = null;
  function getCtx() {
    if (ctxSrc !== inventory) {
      ctxSrc = inventory; const b = new Map(), d = new Set();
      inventory.forEach(x => { const n = clean(x.brand).toLowerCase(); if (n && !b.has(n)) b.set(n, n.split(/[^a-z0-9]+/).filter(t => t.length >= 5 && !BSTOP.has(t))); const dp = clean(x.department).toUpperCase(); if (dp) d.add(dp); });
      ctx = { brands: b, depts: [...d] };
    }
    return ctx;
  }
  function render() {
    const area = $("resultArea"); if (!area || !spec) return;
    const c = chips(spec), shown = ans.rows.slice(0, spec.top || limit), unit = ans.byItem ? "item" : "style";
    const sU = shown.reduce((n, g) => n + g.stock, 0), pl = (n, w) => n.toLocaleString() + " " + w + (n === 1 ? "" : "s");
    const head = spec.top && ans.rows.length > shown.length ? `Top ${shown.length} of ${pl(ans.rows.length, unit)} • ${sU.toLocaleString()} units` : `${pl(ans.rows.length, unit)} • ${ans.units.toLocaleString()} units`;
    const chipHtml = c.map(([k, v, l]) => `<span class="x-chip" data-k="${esc(k)}" data-v="${esc(v)}">${esc(l)} ×</span>`).join("");
    let body;
    if (!ans.rows.length) body = `<div class="details"><p class="hint" style="margin:8px 0">Nothing matches. Tap the × on a tag above to remove it and try again.</p></div>`;
    else body = `<div class="details kw-list">${shown.map((g, i) => {
      const x = g.rep, pr = X.promoFor(x), ph = X.photo(x, "x-th"), fl = X.fLine(x, !ans.byItem);
      const sizes = ans.byItem ? `Size ${esc(clean(sizeOf(x)) || "-")}` : "Sizes: " + (g.items.filter(i2 => nz(i2.closingSoh) > 0).map(i2 => esc(clean(sizeOf(i2)) || "-") + " (" + nz(i2.closingSoh) + ")").slice(0, 10).join(" · ") || "none in stock");
      return `<button class="kw-item" data-s="${i}">${ph}<span class="kw-main"><strong>${esc(x.description || x.productId)}</strong><small>${esc(x.brand)} • ${sizes}</small>${fl}</span>
        <span class="kw-side"><strong>${money(g.price)}</strong><small class="${g.stock > 0 ? "positive" : "zero"}">SOH ${g.stock}</small>${pr ? X.pSide(pr) : ""}</span></button>`;
    }).join("")}</div>${ans.rows.length > shown.length && !spec.top ? `<button class="secondary an-more" id="x-more">Show ${Math.min(30, ans.rows.length - shown.length)} more</button>` : ""}`;
    area.innerHTML = `<div class="result-card"><div class="result-head"><h2>${head}</h2>
      <p>I understood:</p><div>${chipHtml}</div></div>${body}</div>`;
    const more = $("x-more"); if (more) more.onclick = () => { limit += 30; render(); };
  }
  function ask(q) {
    const text = (q != null ? q : $("x-ask").value).trim(); if (!text) return;
    if (!inventory.length) { $("resultArea").innerHTML = `<div class="result-card"><div class="result-head"><h2>No data yet</h2><p>Upload today's SOH file first.</p></div></div>`; return; }
    spec = parse(text, getCtx()); limit = 30; ans = answer(spec, inventory); render();
    $("resultArea").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function mount() {
    const card = document.querySelector(".scanner-card"); if (!card || $("x-ask")) return;
    const ex = ["size 42 black under 300", "top 10 cheapest footwear", "45% off lacoste size 40", "fixture 453", "best selling bags"];
    card.insertAdjacentHTML("beforeend", `<div class="or"><span>OR ASK A QUESTION</span></div>
      <div class="search-row"><input id="x-ask" type="text" placeholder="e.g. size 42 black under 300" autocomplete="off"><button class="primary" id="x-askBtn">Ask</button><button class="secondary" id="x-mic" title="Speak" hidden>🎤</button></div>
      <div class="x-ex">${ex.map(e => `<span class="x-chip" data-ex="${esc(e)}">${esc(e)}</span>`).join("")}</div>
      <p class="hint">Works with: size, colour, brand, price (under / over / between), extra % off, in stock, top 10, cheapest, most sold, fixture number.</p>`);
    const st = document.createElement("style");
    st.textContent = ".x-chip{display:inline-block;background:#eef2ff;border:1px solid #c7d2fe;color:#3730a3;border-radius:999px;padding:3px 10px;margin:6px 6px 0 0;font-size:13px;cursor:pointer}.x-ex{margin-top:2px}";
    document.head.appendChild(st);
    $("x-askBtn").onclick = () => ask();
    $("x-ask").addEventListener("keydown", e => { if (e.key === "Enter") ask(); });
    card.addEventListener("click", e => { const c = e.target.closest("[data-ex]"); if (c) { $("x-ask").value = c.dataset.ex; ask(); } });
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) { const mic = $("x-mic"); mic.hidden = false; mic.onclick = () => { const r = new SR(); r.lang = "en-US"; r.onresult = ev => { $("x-ask").value = ev.results[0][0].transcript; ask(); }; r.onerror = () => { }; try { r.start(); } catch (_) { } }; }
    $("resultArea").addEventListener("click", e => {
      const chip = e.target.closest(".x-chip[data-k]"); if (chip && spec) { drop(spec, chip.dataset.k, chip.dataset.v); limit = 30; ans = answer(spec, inventory); render(); return; }
      const row = e.target.closest(".kw-item[data-s]"); if (!row || !ans) return;
      showProduct(ans.rows[+row.dataset.s].rep);
      const rc = document.querySelector("#resultArea .result-card");
      if (rc) { const b = document.createElement("button"); b.className = "secondary kw-back"; b.textContent = "← Back to answers"; b.addEventListener("click", render); rc.insertBefore(b, rc.firstChild); }
      $("resultArea").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  window.SMART = { parse, answer, matches, chips };
  mount();
})();
