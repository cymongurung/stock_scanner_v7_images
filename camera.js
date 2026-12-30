/* camera.js - "Camera" page: take or upload a customer's picture, see up to 6 similar items, tap one to get
   its barcode, sizes and stock. Free: everything runs on the phone, the picture is never sent anywhere.
   Load it LAST, after app.js and extras.js. It does not change those files.
   How it finds the item:
     1. reads the text in the picture (brand, name, price, item code)
     2. compares the picture with the website photos listed in photo-index.json (made by build_photo_index.py) */
(function () {
  "use strict";
  const X = window.XTRAS;
  if (!X) { console.error("camera.js: extras.js must load first"); return; }

  /* ---------- settings ---------- */
  const MAX_RESULTS = 6;
  const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
  const TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";
  const MODEL_URLS = ["photo-model.onnx", "https://huggingface.co/Xenova/dinov2-small/resolve/main/onnx/model_quantized.onnx"];
  const el = id => document.getElementById(id);

  /* ---------- 1. put the page and the buttons into the app ---------- */
  document.querySelector('.nav[data-page="scanner"]').insertAdjacentHTML("afterend",
    `<button class="nav" data-page="camera">◉ <span>Camera</span></button>`);
  el("scannerPage").insertAdjacentHTML("afterend", `
<section class="page" id="cameraPage">
  <div class="panel">
    <h2>Find by picture</h2>
    <p class="hint" style="margin:0 0 16px">Use a picture of the customer's screen, or a screenshot they sent you.</p>
    <div class="cam-btns">
      <button class="primary big" id="camOpen">📷 Open Camera</button>
      <button class="secondary cam-up" id="camUpload">🖼 Upload Photo</button>
    </div>
    <input type="file" id="camFileShot" accept="image/*" capture="environment" hidden>
    <input type="file" id="camFilePick" accept="image/*" hidden>
    <div id="camEdit" class="hidden">
      <p class="hint">Drag the corners so the box is close around the item. Leave out the text and the edges of the phone.</p>
      <div class="cam-stage" id="camStage"><canvas id="camCanvas"></canvas>
        <div class="cam-box" id="camBox"><i data-c="tl"></i><i data-c="tr"></i><i data-c="bl"></i><i data-c="br"></i></div></div>
      <button class="primary big" id="camFind">Find item</button>
    </div>
    <div id="camMsg" class="message hidden" role="status"></div>
  </div>
  <div id="camResult"></div>
</section>`);
  el("openScanner").closest(".scanner-card").querySelector(".card-header-actions").insertAdjacentHTML("afterend",
    `<button class="secondary cam-up" id="camShortcut" style="margin:10px 0 14px">🖼 Find by customer picture</button>`);

  const css = document.createElement("style");
  css.textContent = `
.cam-btns{display:grid;grid-template-columns:1fr 1fr;gap:10px}.cam-up{width:100%;font-size:16px;padding:15px}.cam-btns button{font-size:15px;padding:15px 6px;white-space:nowrap}
.cam-stage{position:relative;margin:10px auto 14px;width:fit-content;max-width:100%;touch-action:none;user-select:none;-webkit-user-select:none;overflow:hidden;border-radius:12px;background:#111827}
.cam-stage canvas{display:block;max-width:100%;max-height:60vh}
.cam-box{position:absolute;border:2px solid #fff;box-shadow:0 0 0 2000px rgba(17,24,39,.55);cursor:move}
.cam-box i{position:absolute;width:44px;height:44px;margin:-22px;display:flex;align-items:center;justify-content:center}
.cam-box i:after{content:"";width:18px;height:18px;border-radius:50%;background:#fff;border:3px solid #087f5b}
.cam-box [data-c=tl]{left:0;top:0}.cam-box [data-c=tr]{left:100%;top:0}.cam-box [data-c=bl]{left:0;top:100%}.cam-box [data-c=br]{left:100%;top:100%}
.cam-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:16px}
.cam-card{display:flex;flex-direction:column;gap:3px;text-align:left;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px;cursor:pointer;font-family:inherit;color:var(--text);min-width:0}
.cam-card:active{background:var(--soft)}.cam-card .x-ph{height:150px;border:0;margin-bottom:4px}
.cam-card strong{font-size:14px;overflow-wrap:anywhere}.cam-card small{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
.cam-card .ok{color:var(--green);font-weight:700}.cam-card .no-stock{color:var(--red);font-weight:700}
.cam-none{padding:0 16px 18px}.cam-none .actions{padding:10px 0 0}
@media(max-width:720px){.cam-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:380px){.cam-btns{grid-template-columns:1fr}}`;
  document.head.appendChild(css);

  function openPage() { showPage("camera"); el("pageTitle").textContent = "Camera"; }
  document.querySelector('.nav[data-page="camera"]').addEventListener("click", openPage);
  el("camShortcut").addEventListener("click", openPage);
  el("camOpen").addEventListener("click", () => el("camFileShot").click());
  el("camUpload").addEventListener("click", () => el("camFilePick").click());
  ["camFileShot", "camFilePick"].forEach(id => el(id).addEventListener("change", e => {
    const f = e.target.files[0]; e.target.value = ""; if (f) loadPicture(f);
  }));

  function msg(text, isError) {
    const m = el("camMsg"); m.textContent = text || "";
    m.className = "message" + (isError ? " error" : "") + (text ? "" : " hidden");
  }

  /* ---------- 2. show the picture with a box the user can move ---------- */
  const canvas = el("camCanvas");
  let box = null;                                    // {x,y,w,h} as parts of the picture, 0 to 1
  async function loadPicture(file) {
    msg(""); el("camResult").innerHTML = "";
    const url = URL.createObjectURL(file), im = new Image();
    try {
      await new Promise((ok, bad) => { im.onload = ok; im.onerror = bad; im.src = url; });
    } catch (_) {
      el("camEdit").classList.add("hidden");
      msg("This picture could not be opened. Please try another photo or a screenshot.", true); return;
    } finally { URL.revokeObjectURL(url); }
    const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
    canvas.width = Math.round(im.naturalWidth * k); canvas.height = Math.round(im.naturalHeight * k);
    canvas.getContext("2d").drawImage(im, 0, 0, canvas.width, canvas.height);
    // a phone screen is tall and the product photo is in its upper part, so start the box there
    box = canvas.height / canvas.width > 1.5 ? { x: .05, y: .12, w: .9, h: .5 } : { x: .04, y: .04, w: .92, h: .92 };
    el("camEdit").classList.remove("hidden"); drawBox();
    el("camFind").scrollIntoView({ behavior: "smooth", block: "end" });
  }
  function drawBox() {
    const s = el("camBox").style;
    s.left = box.x * 100 + "%"; s.top = box.y * 100 + "%"; s.width = box.w * 100 + "%"; s.height = box.h * 100 + "%";
  }
  let drag = null;
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  el("camBox").addEventListener("pointerdown", e => {
    e.preventDefault(); el("camBox").setPointerCapture(e.pointerId);
    drag = { c: e.target.dataset.c || "", x: e.clientX, y: e.clientY, b: { ...box } };
  });
  el("camBox").addEventListener("pointermove", e => {
    if (!drag) return;
    const r = canvas.getBoundingClientRect(), dx = (e.clientX - drag.x) / r.width, dy = (e.clientY - drag.y) / r.height, b = drag.b, M = .12;
    if (!drag.c) box = { x: lim(b.x + dx, 0, 1 - b.w), y: lim(b.y + dy, 0, 1 - b.h), w: b.w, h: b.h };
    else {
      let l = b.x, t = b.y, rr = b.x + b.w, bb = b.y + b.h;
      if (drag.c[1] === "l") l = lim(l + dx, 0, rr - M); else rr = lim(rr + dx, l + M, 1);
      if (drag.c[0] === "t") t = lim(t + dy, 0, bb - M); else bb = lim(bb + dy, t + M, 1);
      box = { x: l, y: t, w: rr - l, h: bb - t };
    }
    drawBox();
  });
  ["pointerup", "pointercancel"].forEach(n => el("camBox").addEventListener(n, () => { drag = null; }));

  /* ---------- 3. read the text ---------- */
  const scripts = {};
  function loadScript(src) {
    return scripts[src] = scripts[src] || new Promise((ok, bad) => {
      const s = document.createElement("script"); s.src = src; s.onload = ok;
      s.onerror = () => { delete scripts[src]; s.remove(); bad(new Error("Could not load " + src)); };
      document.head.appendChild(s);
    });
  }
  let reader = null;
  async function readText() {
    await loadScript(TESS);
    reader = reader || Tesseract.createWorker("eng").catch(e => { reader = null; throw e; });
    return (await (await reader).recognize(canvas)).data.text || "";
  }

  /* ---------- 4. compare with the website photos ---------- */
  let indexJob = null, sessionJob = null;
  function loadIndex() {
    return indexJob = indexJob || (async () => {
      const r = await fetch("photo-index.json");
      if (r.status === 404) return null;             // the file has not been made yet: text search still works
      if (!r.ok) throw new Error("photo-index.json: " + r.status);
      const j = await r.json(), raw = atob(j.vec), v = new Int8Array(raw.length);
      for (let i = 0; i < raw.length; i++) v[i] = raw.charCodeAt(i);
      if (v.length !== j.items.length * j.dim) throw new Error("photo-index.json is not complete");
      j.items.forEach(it => { if (it[4] && !X.imgMap.has(it[0])) X.imgMap.set(it[0], it[4]); });   // addresses known to work
      return { dim: j.dim, items: j.items, vec: v, model: j.model };
    })().catch(e => { indexJob = null; throw e; });
  }
  // the matching model is about 20-25 MB, so keep it on the phone after the first download
  function store(mode, fn) {
    return new Promise((ok, bad) => {
      const o = indexedDB.open("TheDealPhotoModel", 1);
      o.onupgradeneeded = () => o.result.createObjectStore("m");
      o.onerror = () => bad(o.error);
      o.onsuccess = () => {
        const t = o.result.transaction("m", mode), q = fn(t.objectStore("m"));
        t.oncomplete = () => { o.result.close(); ok(q.result); };
        t.onerror = t.onabort = () => { o.result.close(); bad(t.error); };
      };
    });
  }
  async function modelBytes(id) {
    const saved = await store("readonly", s => s.get(id)).catch(() => null);
    if (saved) return saved;
    msg("First time only: downloading the photo matcher. This can take a minute…");
    for (const u of MODEL_URLS) {
      try {
        const r = await fetch(u); if (!r.ok) continue;
        const b = await r.arrayBuffer();
        await store("readwrite", s => { s.clear(); return s.put(b, id); }).catch(() => {});
        return b;
      } catch (_) {}
    }
    throw new Error("The photo matcher could not be downloaded");
  }
  function session(id) {
    return sessionJob = sessionJob || (async () => {
      const bytes = await modelBytes(id);
      await loadScript(ORT + "ort.wasm.min.js");
      ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1;
      return ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ["wasm"] });
    })().catch(e => { sessionJob = null; throw e; });
  }
  // IMPORTANT: prepare() must do the same steps as prepare() in build_photo_index.py
  const MEAN = [.485, .456, .406], STD = [.229, .224, .225], N = 224;
  function prepare(box) {
    const sx = Math.round(box.x * canvas.width), sy = Math.round(box.y * canvas.height),
      sw = Math.max(8, Math.round(box.w * canvas.width)), sh = Math.max(8, Math.round(box.h * canvas.height));
    const c = document.createElement("canvas"); c.width = sw; c.height = sh;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    const d = g.getImageData(0, 0, sw, sh).data, at = (x, y, k) => d[(y * sw + x) * 4 + k];
    const mid = a => { a.sort((p, q) => p - q); return (a[1] + a[2]) / 2; };
    const bg = [0, 1, 2].map(k => mid([at(0, 0, k), at(sw - 1, 0, k), at(0, sh - 1, k), at(sw - 1, sh - 1, k)]));
    let x0 = sw, y0 = sh, x1 = -1, y1 = -1;          // cut away the plain background around the item
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++)
      if (Math.max(Math.abs(at(x, y, 0) - bg[0]), Math.abs(at(x, y, 1) - bg[1]), Math.abs(at(x, y, 2) - bg[2])) > 24) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    if (x1 - x0 < sw * .1 || y1 - y0 < sh * .1) { x0 = 0; y0 = 0; x1 = sw - 1; y1 = sh - 1; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, k = N / Math.max(w, h), o = document.createElement("canvas"); o.width = o.height = N;
    const q = o.getContext("2d", { willReadFrequently: true }); q.fillStyle = "#fff"; q.fillRect(0, 0, N, N);
    q.imageSmoothingQuality = "high"; q.drawImage(c, x0, y0, w, h, (N - w * k) / 2, (N - h * k) / 2, w * k, h * k);
    const p = q.getImageData(0, 0, N, N).data, out = new Float32Array(3 * N * N);
    for (let i = 0; i < N * N; i++) for (let j = 0; j < 3; j++) out[j * N * N + i] = (p[i * 4 + j] / 255 - MEAN[j]) / STD[j];
    return out;
  }
  async function comparePhotos() {
    const ix = await loadIndex(); if (!ix) return null;
    const s = await session(ix.model);
    msg("Comparing photos…"); await new Promise(r => setTimeout(r, 30));
    // look twice: the whole box, and a little further inside it. A loose box then still finds the item.
    const looks = [];
    for (const b of [box, { x: box.x + box.w * .09, y: box.y + box.h * .16, w: box.w * .82, h: box.h * .76 }]) {
      const res = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", prepare(b), [1, 3, N, N]) });
      const v = res[s.outputNames[0]].data.slice(0, ix.dim);
      let len = 0; for (const n of v) len += n * n;
      looks.push(v.map(n => n / (Math.sqrt(len) || 1)));
    }
    return ix.items.map((it, i) => {
      const dot = looks.map(() => 0); let l2 = 0;
      for (let j = 0; j < ix.dim; j++) { const b = ix.vec[i * ix.dim + j]; l2 += b * b; looks.forEach((v, k) => { dot[k] += b * v[j]; }); }
      return { vpn: it[0], brand: it[1], name: it[5] || it[2], pid: it[3], url: it[4], sim: Math.max(...dot) / (Math.sqrt(l2) || 1) };
    });
  }

  /* ---------- 5. score every style and keep the best ones ---------- */
  const flat = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const nameOf = x => { const p = clean(x.description).split(":"); return clean(p[2]) || clean(x.description) || x.productId; };
  const styleKey = x => x.vpn || "id:" + (x.productId || x.barcode);
  const SKIP = new Set("the and for with add bag size guide aed off sale new free delivery women men kids shop search home menu cart wishlist select color colour price product details share deal outlet".split(" "));

  function stockStyles() {                           // one entry per style, all its sizes together
    const m = new Map();
    inventory.forEach(x => {
      if (isNonSale(x)) return;
      const k = styleKey(x); let s = m.get(k);
      if (!s) m.set(k, s = { key: k, items: [], soh: 0 });
      s.items.push(x); s.soh += num(x.closingSoh);
    });
    return m;
  }
  function scoreText(text, styles, webNames) {         // webNames: the product names used on the website
    const t = " " + flat(text) + " ", words = new Set(t.trim().split(" ").filter(w => w.length > 2 && !SKIP.has(w)));
    const codes = new Set((text.match(/\d[\d ]{6,}\d/g) || []).map(c => c.replace(/ /g, "")).concat(text.match(/\d{7,14}/g) || []).map(X.z).filter(Boolean));
    const prices = new Set((text.replace(/(\d)[, ](?=\d{3}\b)/g, "$1").match(/\d+(?:\.\d{1,2})?/g) || []).map(Number).filter(n => n >= 20));
    const brandHit = new Map(), df = new Map(), names = new Map();
    styles.forEach(s => {
      const x = s.items[0], b = flat(x.brand);
      if (!brandHit.has(b)) brandHit.set(b, b.length > 1 && t.includes(" " + b + " "));
      const w = new Set(flat(nameOf(x) + " " + (webNames.get(s.key) || "")).split(" ").filter(q => q.length > 2 && !SKIP.has(q) && !/^\d+$/.test(q)));
      names.set(s.key, w); w.forEach(q => df.set(q, (df.get(q) || 0) + 1));
    });
    const out = new Map(), all = styles.size || 1;
    styles.forEach(s => {
      const x = s.items[0], v = flat(x.vpn);
      const r = { exact: false, brand: brandHit.get(flat(x.brand)), points: 0 };
      if (s.items.some(i => codes.has(X.z(i.productId)) || codes.has(X.z(i.barcode))) || (v.length > 5 && t.includes(" " + v + " "))) r.exact = true;
      if (r.brand) r.points += .3;
      let n = 0; names.get(s.key).forEach(q => { if (words.has(q)) n += Math.log(all / df.get(q)) / Math.log(all + 1); });
      r.points += Math.min(.4, n * .25);
      if (r.points && s.items.some(i => { const p = X.promoFor(i); return prices.has(num(i.retailPrice)) || (p && prices.has(p.fin)); })) r.points += .1;
      out.set(s.key, r);
    });
    return out;
  }
  function rank(styles, textScores, photos) {
    const list = new Map();
    if (textScores) textScores.forEach((t, k) => { if (t.exact || t.points > 0) list.set(k, { key: k, score: (t.exact ? 10 : 0) + t.points, exact: t.exact }); });
    if (photos) {
      // The photo decides, and matching brand/name/price moves an item up.
      // An item with no website photo but the right brand and name must still be shown, just below a photo match.
      const best = Math.max(0, ...photos.map(p => p.sim));
      list.forEach(r => { r.score = r.exact ? r.score : r.score >= .4 ? best - .05 + r.score * .5 : 0; });
      photos.forEach(p => {
        const t = textScores && textScores.get(p.vpn);
        list.set(p.vpn, { key: p.vpn, web: p, exact: !!(t && t.exact), score: p.sim + (t ? (t.exact ? 10 : 0) + t.points * .5 : 0) });
      });
    }
    return [...list.values()].map(r => ({ ...r, web: r.web || webOnly.get(r.key), stock: styles.get(r.key) }))
      .filter(r => r.stock || r.web).sort((a, b) => b.score - a.score || (b.stock ? b.stock.soh : 0) - (a.stock ? a.stock.soh : 0)).slice(0, MAX_RESULTS);
  }

  /* ---------- 6. the "Find item" button ---------- */
  let last = null;
  const webOnly = new Map();
  el("camFind").addEventListener("click", async () => {
    if (!inventory.length) { msg("Upload today's stock file first, then try again.", true); return; }
    const btn = el("camFind"), problems = []; btn.disabled = true; btn.textContent = "Searching…"; el("camResult").innerHTML = "";
    try {
      const styles = stockStyles(); let texts = null, photos = null;
      msg("Reading the text in the picture…");
      try {
        const ix = await loadIndex().catch(() => null), all = new Map(styles);
        // website items that are not in today's file are read too, so the app can say so instead of showing a wrong item
        if (ix) ix.items.forEach(it => { if (!all.has(it[0])) all.set(it[0], { key: it[0], items: [{ vpn: it[0], brand: it[1], description: it[2], productId: it[3] }] }); });
        texts = scoreText(await readText(), all, new Map(ix ? ix.items.map(it => [it[0], it[5] || ""]) : []));
        if (ix) ix.items.forEach(it => { if (!styles.has(it[0])) webOnly.set(it[0], { vpn: it[0], brand: it[1], name: it[5] || it[2], pid: it[3], url: it[4] }); });
      } catch (e) { console.error(e); problems.push("The text could not be read (check your internet)."); }
      const sure = texts && [...texts.values()].some(t => t.exact);
      if (!sure) {
        msg("Looking at the item…");
        try { photos = await comparePhotos(); if (!photos) problems.push("Photo matching is not set up yet, so these results use only the text in the picture."); }
        catch (e) { console.error(e); problems.push("Photo matching did not work this time, so these results use only the text in the picture."); }
      }
      last = rank(styles, texts, photos);
      msg(problems.join(" "), problems.length > 0 && !last.length);
      showMatches();
    } finally { btn.disabled = false; btn.textContent = "Find item"; }
  });

  function card(r, i) {
    const x = r.stock ? r.stock.items[0] : { brand: r.web.brand, vpn: r.key, productId: r.web.pid };
    const ok = r.stock && r.stock.soh > 0;
    const state = !r.stock ? "Not in today's file" : ok ? `Available • ${qty(r.stock.soh)} pcs` : "Not in stock";
    return `<button class="cam-card" data-i="${i}">${X.photo(x, "x-th cam-ph").replace("x-th ", "")}
      <strong>${esc(r.stock ? nameOf(x) : r.web.name)}</strong><small>${esc(x.brand)}</small>
      ${r.stock ? `<small>${money(x.retailPrice)}</small>` : ""}<small class="${ok ? "ok" : "no-stock"}">${state}</small></button>`;
  }
  function showMatches() {
    const none = `<div class="cam-none"><p class="hint">Not here? The item may have no website photo yet. Move the box closer around the item and try again, or search by name.</p>
      <div class="actions"><button class="secondary" id="camByName">Search by name</button></div></div>`;
    el("camResult").innerHTML = `<div class="result-card"><div class="result-head"><h2>${last.length ? (last[0].exact ? "Item code found" : "Tap the correct item") : "No match found"}</h2>
      <p>${last.length ? "Best match first." : "I could not find this item. This does not mean it is out of stock."}</p></div>
      ${last.length ? `<div class="cam-grid">${last.map(card).join("")}</div>` : ""}${none}</div>`;
    el("camResult").querySelectorAll(".cam-card").forEach(b => b.addEventListener("click", () => pick(last[+b.dataset.i])));
    el("camByName").addEventListener("click", () => { showPage("scanner"); el("keywordInput").focus(); });
    el("camResult").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function pick(r) {
    if (!r.stock) { window.open(dealSearchLink(r.web.pid), "_blank", "noopener"); return; }
    const x = r.stock.items.find(i => num(i.closingSoh) > 0) || r.stock.items[0];
    showPage("scanner"); el("searchInput").value = x.barcode || x.productId; showProduct(x);
    const c = document.querySelector("#resultArea .result-card"), back = document.createElement("button");
    back.className = "secondary kw-back"; back.textContent = "← Back to photo matches"; back.addEventListener("click", openPage);
    c.insertBefore(back, c.firstChild);
    el("resultArea").scrollIntoView({ behavior: "smooth", block: "start" });
  }
})();
