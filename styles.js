// =====================================================================
// Styles + Photos view
// Loaded AFTER app.js, so it can use app.js helpers: inventory, $, esc, clean,
// money, qty, num, sizeOf, sizeRank, vpnColor, isNonSale, uniqSorted,
// fillSelect, dealSearchLink, showProduct, showPage, parseCSVLine.
// =====================================================================

// ---------- Settings you may want to change ----------
// Website image server. The "dw<hash>" part of the real address cannot be guessed,
// so this is a best guess WITHOUT it. images.csv (made by fetch_images.py) is the reliable source.
const SP_IMAGE_BASE = "https://www.thedealoutlet.com/dw/image/v2/BGBX_PRD/on/demandware.static/-/Sites-thedealoutlet-master-catalog/default/images/";
const SP_THUMB = "sw=300&sh=450";
const SP_LARGE = "sw=669&sh=1124";
const SP_PAGE_SIZE = 30;      // styles shown at a time
const SP_MAX_IDS = 6;         // max item numbers tried per style on the website image server

// ---------- State ----------
const SP_VIEWS = ["Styles + photos", "Item cards", "Table"];
let spView = 0;
let spAll = [];               // every style (built from inventory)
let spBuiltFor = null;        // which inventory array spAll was built from
let spList = [];              // styles after filters
let spLimit = SP_PAGE_SIZE;
let spPhotoMap = new Map();   // vpn -> image url (from images.csv)
let spSheetStyle = null;
let spSheetItem = null;

// ---------- Small helpers ----------
function spSafeUrl(u){ return /^(https?:\/\/|images\/)/i.test(u); }

// Change the size part of a website image address (?sw=..&sh=..). Other addresses are left alone.
function spSized(url, large){
  if(/\/dw\/image\//.test(url)) return url.split("?")[0] + "?" + (large ? SP_LARGE : SP_THUMB);
  return url;
}

function spGoogle(q){ return "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(q); }

function spLock(on){ document.body.style.overflow = on ? "hidden" : ""; }

// ---------- images.csv (vpn,url) ----------
async function spLoadPhotoMap(){
  try{
    const r = await fetch("images.csv", {cache:"no-cache"});
    if(!r.ok) return;
    const text = await r.text();
    const m = new Map();
    text.split(/\r?\n/).forEach(line => {
      if(!line.trim()) return;
      const cells = parseCSVLine(line).map(clean);
      const v = cells[0], u = cells[1];
      if(!v || !u || v.toLowerCase() === "vpn" || !spSafeUrl(u)) return;
      if(!m.has(v)) m.set(v, u);
    });
    spPhotoMap = m;
    if($("stylesPage").classList.contains("active")) spRender();
  }catch(e){ /* no images.csv yet: that is fine */ }
}

// ---------- Build styles (one per VPN = one style in one colour) ----------
function spBuild(){
  const map = new Map();
  inventory.forEach(x => {
    const key = x.vpn ? "v:" + x.vpn : "p:" + (x.productId || x.barcode);
    let s = map.get(key);
    if(!s){ s = {key, vpn: x.vpn || "", items: []}; map.set(key, s); }
    s.items.push(x);
  });
  spAll = [...map.values()].map(spFinish);
  spBuiltFor = inventory;
}

function spFinish(s){
  s.items.sort((a,b) => {
    const ra = sizeRank(sizeOf(a)), rb = sizeRank(sizeOf(b));
    return ra[0]-rb[0] || ra[1]-rb[1] || sizeOf(a).localeCompare(sizeOf(b));
  });
  const first = s.items.find(x => num(x.closingSoh) > 0) || s.items[0];   // first size that is in stock
  s.first = first;
  s.brand = clean(first.brand);
  s.dept = clean(first.department);
  const parts = clean(first.description).split(":");
  s.name = (parts.length > 2 ? parts.slice(2).join(":") : clean(first.description)).trim() || clean(first.productId);
  s.color = s.vpn ? vpnColor(s.vpn) : "";
  s.price = num(first.retailPrice);
  s.orig = num(first.originalPrice);
  s.disc = (s.orig > s.price && s.price > 0) ? Math.round((1 - s.price / s.orig) * 100) : 0;
  s.units = s.items.reduce((t,x) => t + Math.max(0, num(x.closingSoh)), 0);
  s.sold = s.items.reduce((t,x) => t + num(x.sold), 0);
  s.nonSale = isNonSale(first);
  return s;
}

// ---------- Photo box ----------
// Candidate order: images.csv, local images/<style>.jpg, website image server by item number.
function spCandidates(st, large){
  const c = [];
  const fromCsv = spPhotoMap.get(st.vpn);
  if(fromCsv) c.push(spSized(fromCsv, large));
  if(st.vpn) c.push("images/" + encodeURIComponent(st.vpn) + ".jpg");
  const seen = new Set();
  for(const x of st.items){
    const id = clean(x.productId);
    if(!id || seen.has(id)) continue;
    seen.add(id);
    c.push(SP_IMAGE_BASE + encodeURIComponent(id) + "_1.jpg?" + (large ? SP_LARGE : SP_THUMB));
    if(seen.size >= SP_MAX_IDS) break;
  }
  return c;
}

function spNoPhoto(){ return `<span class="no-photo">No photo - tap to search Google</span>`; }

function spPhotoBox(st, large){
  const c = spCandidates(st, large);
  const first = c.shift();
  const q = (st.brand + " " + (st.vpn || st.first.productId)).trim();
  const inner = first
    ? `<img src="${esc(first)}" data-next="${esc(JSON.stringify(c))}" loading="lazy" referrerpolicy="no-referrer" alt="">`
    : spNoPhoto();
  return `<div class="photo-box${large ? " big" : ""}" data-q="${esc(q)}">${inner}</div>`;
}

// Try the next candidate for a photo; when none are left show the "No photo" box.
function spTryNext(img){
  let rest = [];
  try{ rest = JSON.parse(img.getAttribute("data-next")) || []; }catch(e){}
  const box = img.parentElement;
  if(rest.length){
    box.classList.remove("ok");
    img.setAttribute("data-next", JSON.stringify(rest.slice(1)));
    img.src = rest[0];
  }else{
    box.classList.remove("ok");
    box.innerHTML = spNoPhoto();
  }
}

// "error" and "load" do not bubble, so listen in the capture phase on the document
document.addEventListener("error", e => {
  const img = e.target;
  if(img instanceof HTMLImageElement && img.hasAttribute("data-next")) spTryNext(img);
}, true);

document.addEventListener("load", e => {
  const img = e.target;
  if(!(img instanceof HTMLImageElement) || !img.hasAttribute("data-next")) return;
  // some servers answer "not found" with a tiny placeholder picture: treat that as an error too
  if(img.naturalWidth && img.naturalWidth < 20) { spTryNext(img); return; }
  img.parentElement.classList.add("ok");
}, true);

// Tap a photo box: loaded photo -> lightbox, empty box -> Google Images
document.addEventListener("click", e => {
  const box = e.target.closest && e.target.closest(".photo-box");
  if(!box) return;
  e.preventDefault();
  const img = box.querySelector("img");
  if(box.classList.contains("ok") && img){
    spOpenLightbox(spSized(img.currentSrc || img.src, true), img.currentSrc || img.src);
  }else{
    window.open(spGoogle(box.dataset.q || ""), "_blank", "noopener");
  }
});

// ---------- Lightbox ----------
function spOpenLightbox(src, fallback){
  const im = $("spLbImg");
  im.onerror = () => { if(fallback && im.src !== fallback) im.src = fallback; };
  im.src = src;
  $("spLightbox").classList.remove("hidden");
  spLock(true);
}
function spCloseLightbox(){
  $("spLightbox").classList.add("hidden");
  $("spLbImg").removeAttribute("src");
  spLock(!$("spSheet").classList.contains("hidden"));
}
$("spLightbox").addEventListener("click", spCloseLightbox);
document.addEventListener("keydown", e => {
  if(e.key !== "Escape") return;
  if(!$("spLightbox").classList.contains("hidden")) spCloseLightbox();
  else if(!$("spSheet").classList.contains("hidden")) spCloseSheet();
});

// ---------- Detail sheet (one size) ----------
function spChips(st, currentItem){
  return `<div class="sp-chips">${st.items.map((x,j) => {
    const q = num(x.closingSoh);
    const cls = q >= 2 ? "g" : q === 1 ? "a" : "r";
    return `<button class="sp-chip ${cls}${x === currentItem ? " cur" : ""}" data-j="${j}"><b>${esc(sizeOf(x) || "–")}</b><small>${q}</small></button>`;
  }).join("")}</div>`;
}

function spOpenSheet(st, item){
  spSheetStyle = st;
  spSheetItem = item;
  const q = num(item.closingSoh);
  const consign = ["yes","y"].includes(clean(item.consignment).toLowerCase()) ? "Yes (Consignment)" : "No";
  const query = (st.brand + " " + (st.vpn || item.productId)).trim();
  $("spSheetBody").innerHTML = `
    <button class="sheet-close" id="spSheetClose" aria-label="Close">✕</button>
    ${spPhotoBox(st, true)}
    <h2>${esc(st.name)}</h2>
    <p class="hint" style="margin:4px 0 0">${esc(st.brand)}${st.dept ? " • " + esc(st.dept) : ""}${st.color ? " • " + esc(st.color) : ""}</p>
    <div class="sp-meta">
      <div class="metric"><label>Price</label><strong>${money(item.retailPrice)}</strong></div>
      <div class="metric"><label>Size</label><strong>${esc(sizeOf(item) || "–")}</strong></div>
      <div class="metric"><label>Stock</label><strong class="${q > 0 ? "positive" : "zero"}">${qty(item.closingSoh)}</strong></div>
    </div>
    <label class="rp-label" style="margin-top:0">All sizes - tap to switch</label>
    ${spChips(st, item)}
    <div class="details" style="padding:10px 0 0">
      <div class="detail-row"><span>Product ID</span><strong>${esc(item.productId || "—")}</strong></div>
      <div class="detail-row"><span>Barcode</span><strong>${esc(item.barcode || "—")}</strong></div>
      <div class="detail-row"><span>Style code (VPN)</span><strong>${esc(st.vpn || "—")}</strong></div>
      <div class="detail-row"><span>Consignment</span><strong>${esc(consign)}</strong></div>
      <div class="detail-row"><span>Description</span><strong>${esc(item.description)}</strong></div>
    </div>
    <div class="actions" style="padding:14px 0 0">
      <a class="secondary sp-btn" href="${esc(spGoogle(query))}" target="_blank" rel="noopener noreferrer">Find photos on Google</a>
      <a class="primary sp-btn" href="${esc(dealSearchLink(item.productId))}" target="_blank" rel="noopener noreferrer">Website</a>
    </div>
    <div class="actions" style="padding:10px 0 0"><button class="secondary" id="spToScanner">Open in scanner view</button></div>`;
  $("spSheet").classList.remove("hidden");
  spLock(true);
}

function spCloseSheet(){
  $("spSheet").classList.add("hidden");
  $("spSheetBody").innerHTML = "";
  spSheetStyle = null;
  spLock(false);
}

$("spSheet").addEventListener("click", e => {
  if(e.target === $("spSheet") || e.target.closest("#spSheetClose")){ spCloseSheet(); return; }
  const chip = e.target.closest(".sp-chip");
  if(chip && spSheetStyle){ spOpenSheet(spSheetStyle, spSheetStyle.items[Number(chip.dataset.j)]); return; }
  if(e.target.closest("#spToScanner") && spSheetStyle){
    const st = spSheetStyle;
    const item = spSheetItem || st.first;
    spCloseSheet();
    showPage("scanner");
    showProduct(item);
    const card = document.querySelector("#resultArea .result-card");
    if(card){
      const back = document.createElement("button");
      back.className = "secondary kw-back";
      back.textContent = "← Back to styles";
      back.addEventListener("click", () => showPage("styles"));
      card.insertBefore(back, card.firstChild);
    }
    $("resultArea").scrollIntoView({behavior:"smooth", block:"start"});
  }
});

// ---------- Filters ----------
function spRefreshOptions(){
  const base = $("spHideNonSale").checked ? spAll.filter(s => !s.nonSale) : spAll;
  fillSelect("spDept", uniqSorted(base.map(s => s.dept)), "All categories");
  const dep = $("spDept").value;
  const list = dep ? base.filter(s => s.dept === dep) : base;
  fillSelect("spBrand", uniqSorted(list.map(s => s.brand)), "All brands");
  // discount controls only make sense when the file has an original-price column
  const anyDisc = spAll.some(s => s.disc > 0);
  $("spDiscWrap").classList.toggle("hidden", !anyDisc);
  $("spSort").querySelector('option[value="discount"]').disabled = !anyDisc;
  if(!anyDisc){ $("spDisc").value = "0"; if($("spSort").value === "discount") $("spSort").value = "stock"; }
}

function spFilter(){
  const hide = $("spHideNonSale").checked, dep = $("spDept").value, brand = $("spBrand").value;
  const stock = $("spStock").value, disc = Number($("spDisc").value), sort = $("spSort").value;
  const list = spAll.filter(s =>
    !(hide && s.nonSale) &&
    (!dep || s.dept === dep) &&
    (!brand || s.brand === brand) &&
    (stock === "all" || (stock === "in" && s.units > 0) || (stock === "low" && s.units >= 1 && s.units <= 3) || (stock === "out" && s.units <= 0)) &&
    (disc === 0 || (disc === 1 ? s.disc > 0 : s.disc >= disc)));
  const byName = (a,b) => a.name.localeCompare(b.name);
  list.sort((a,b) =>
    sort === "cheap"    ? (a.price - b.price || byName(a,b)) :
    sort === "expensive"? (b.price - a.price || byName(a,b)) :
    sort === "discount" ? (b.disc - a.disc || byName(a,b)) :
    sort === "sold"     ? (b.sold - a.sold || byName(a,b)) :
    sort === "brand"    ? (a.brand.localeCompare(b.brand) || byName(a,b)) :
                          (b.units - a.units || byName(a,b)));
  return list;
}

// ---------- Rendering ----------
function spPriceHtml(s){
  return `<div class="sp-price"><b>${money(s.price)}</b>${s.disc > 0 ? ` <s>${money(s.orig)}</s> <span class="sp-badge">-${s.disc}%</span>` : ""}</div>`;
}

function spCardsHtml(shown){
  return shown.map((s,i) => `
    <div class="sp-card">
      <div class="sp-row">
        ${spPhotoBox(s, false)}
        <div class="sp-info" data-open="${i}">
          <strong class="sp-brand">${esc(s.brand || "—")}</strong>
          <span class="sp-name">${esc(s.name)}</span>
          ${s.color ? `<small>Colour: ${esc(s.color)}</small>` : ""}
          ${spPriceHtml(s)}
          <small>${esc(s.dept)}${s.vpn ? " • " + esc(s.vpn) : ""}</small>
          <small class="${s.units > 0 ? "positive" : "zero"}">${qty(s.units)} unit${s.units === 1 ? "" : "s"}</small>
        </div>
      </div>
      ${spChips(s, null).replace(/data-j=/g, `data-i="${i}" data-j=`)}
    </div>`).join("");
}

function spItemsHtml(shown){
  const rows = [];
  shown.forEach((s,i) => s.items.forEach((x,j) => rows.push(`
    <button class="kw-item" data-i="${i}" data-j="${j}">
      <span class="kw-main">
        <strong>${esc(s.name)} • ${esc(sizeOf(x) || "–")}</strong>
        <small>${esc(s.brand)} • ${esc(x.productId)}${s.color ? " • " + esc(s.color) : ""}</small>
      </span>
      <span class="kw-side">
        <strong>${money(x.retailPrice)}</strong>
        <small class="${num(x.closingSoh) > 0 ? "positive" : "zero"}">SOH ${qty(x.closingSoh)}</small>
      </span>
    </button>`)));
  return `<div class="details kw-list">${rows.join("")}</div>`;
}

function spTableHtml(shown){
  const rows = [];
  shown.forEach((s,i) => s.items.forEach((x,j) => rows.push(`
    <tr class="sp-tap" data-i="${i}" data-j="${j}">
      <td>${esc(s.vpn)}</td><td>${esc(s.brand)}</td><td>${esc(s.name)}</td><td>${esc(sizeOf(x) || "–")}</td>
      <td>${money(x.retailPrice)}</td>
      <td class="soh ${num(x.closingSoh) > 0 ? "positive" : "zero"}">${qty(x.closingSoh)}</td>
      <td>${esc(x.productId)}</td><td>${esc(x.barcode)}</td>
    </tr>`)));
  return `<div class="table-wrap"><table>
    <thead><tr><th>Style (VPN)</th><th>Brand</th><th>Description</th><th>Size</th><th>Price</th><th>SOH</th><th>Product ID</th><th>Barcode</th></tr></thead>
    <tbody>${rows.join("")}</tbody></table></div>`;
}

function spRender(){
  if(!inventory.length){
    $("spResult").innerHTML = `<div class="result-card"><div class="result-head"><h2>No data yet</h2><p>Upload today's SOH file first.</p></div></div>`;
    return;
  }
  if(spBuiltFor !== inventory){ spBuild(); spRefreshOptions(); }
  spList = spFilter();
  if(!spList.length){
    $("spResult").innerHTML = `<div class="result-card"><div class="result-head"><h2>No styles match</h2><p>Try removing a filter.</p></div></div>`;
    return;
  }
  const shown = spList.slice(0, spLimit);
  const units = spList.reduce((t,s) => t + s.units, 0);
  const body = spView === 0 ? spCardsHtml(shown) : spView === 1 ? spItemsHtml(shown) : spTableHtml(shown);
  $("spResult").innerHTML = `
    <div class="result-card">
      <div class="result-head">
        <h2>${spList.length.toLocaleString()} style${spList.length === 1 ? "" : "s"}</h2>
        <p>${units.toLocaleString()} units • showing ${shown.length.toLocaleString()}${spList.length > shown.length ? " of " + spList.length.toLocaleString() : ""} • tap a size for details</p>
      </div>
      ${body}
      ${spList.length > shown.length ? `<button class="secondary an-more" id="spMore">Show ${Math.min(SP_PAGE_SIZE, spList.length - shown.length)} more</button>` : ""}
    </div>`;
  $("spView").textContent = "View: " + SP_VIEWS[spView];
}

// ---------- Events ----------
$("spResult").addEventListener("click", e => {
  if(e.target.closest(".photo-box")) return;        // handled by the document listener above
  if(e.target.closest("#spMore")){ spLimit += SP_PAGE_SIZE; spRender(); return; }
  const shown = spList.slice(0, spLimit);
  const tap = e.target.closest("[data-j]");
  if(tap){
    const st = shown[Number(tap.dataset.i)];
    if(st) spOpenSheet(st, st.items[Number(tap.dataset.j)]);
    return;
  }
  const info = e.target.closest("[data-open]");
  if(info){
    const st = shown[Number(info.dataset.open)];
    if(st) spOpenSheet(st, st.first);               // first in-stock size
  }
});

$("spView").addEventListener("click", () => { spView = (spView + 1) % SP_VIEWS.length; spRender(); });
function spResetAndRender(){ spLimit = SP_PAGE_SIZE; spRender(); }
$("spDept").addEventListener("change", () => { spRefreshOptions(); spResetAndRender(); });
$("spHideNonSale").addEventListener("change", () => { spRefreshOptions(); spResetAndRender(); });
["spBrand","spStock","spDisc","spSort"].forEach(id => $(id).addEventListener("change", spResetAndRender));

// Called by showPage("styles") in app.js
function openStyles(){
  if(inventory.length && spBuiltFor !== inventory){ spBuild(); spRefreshOptions(); }
  spRender();
}

spLoadPhotoMap();
