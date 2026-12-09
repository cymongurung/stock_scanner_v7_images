/* share.js - "Share on WhatsApp" for the item card: sends name, price, extra-discount price and the sizes
   in stock (never stock numbers or fixtures) plus the photo. Load AFTER app.js and extras.js. */
(function () {
  "use strict";
  const X = window.XTRAS;
  if (!X) return;
  const SHARE_FOOTER = "The Deal";                    // last line of every message - change it here if you like
  const $ = id => document.getElementById(id);
  const nz = v => Number(String(v == null ? "" : v).replace(/,/g, "")) || 0;
  let cur = null, photoUrl = "", photoFile = null, photoNote = "";

  function sizesInStock(x) {                          // e.g. ["40","41","42"], in the same order as the size grid
    const list = (typeof sizeItemsFor === "function" ? sizeItemsFor(x) : []).filter(i => nz(i.closingSoh) > 0).map(i => sizeOf(i));
    if (!list.length && nz(x.closingSoh) > 0 && sizeOf(x)) list.push(sizeOf(x));
    return list.filter((s, i, a) => s && a.indexOf(s) === i);
  }
  function build(x, o) {
    const nm = (clean(x.description).split(":")[2] || clean(x.description)).trim();
    const out = ["*" + [clean(x.brand), nm].filter(Boolean).join(" - ") + "*"];
    if (nz(x.retailPrice) > 0) out.push("Price: " + money(x.retailPrice));
    const p = X.promoFor(x);
    if (o.disc && p) out.push(p.fin > 0 ? `Extra ${p.pct}% OFF: *${money(p.fin)}*` : `Extra ${p.pct}% OFF`);
    const sz = sizesInStock(x);
    if (sz.length) out.push("Sizes available: " + sz.join(", "));
    if (o.photo && o.url) out.push(o.url);
    if (SHARE_FOOTER) out.push(SHARE_FOOTER);
    return out.join("\n");
  }
  function normNum(s) {                               // 050 123 4567 / 50 123 4567 / +971 50 123 4567 -> 971501234567
    let d = String(s || "").replace(/[^\d]/g, "");
    if (!d) return "";
    if (d.startsWith("00")) d = d.slice(2);
    else if (d.startsWith("0") && d.length === 10) d = "971" + d.slice(1);
    else if (d.length === 9 && d.startsWith("5")) d = "971" + d;
    return d;
  }

  const st = document.createElement("style");
  st.textContent = `.x-share{color:#075e54;border-color:#9bd8c0;background:#e9fbf3;font-weight:600;cursor:pointer;font-family:inherit}
#x-sh{display:none;position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9998;align-items:flex-end;justify-content:center}
#x-sh .b{background:#fff;color:#111;width:100%;max-width:520px;max-height:92vh;overflow:auto;border-radius:18px 18px 0 0;padding:16px}
#x-sh h3{margin:0 0 8px}#x-sh label{display:block;font-size:13px;color:#475467;margin:10px 0 4px}
#x-sh input[type=tel],#x-sh textarea{width:100%;box-sizing:border-box;border:1px solid #d0d5dd;border-radius:10px;padding:10px;font:inherit;font-size:16px}
#x-sh .chk{display:flex;gap:8px;align-items:center;color:#111;font-size:14px;margin:8px 0}
#x-sh .note{font-size:12.5px;color:#475467;margin:6px 0}
#x-sh .row{display:flex;gap:10px;margin-top:12px}#x-sh .row button{flex:1;padding:12px;border-radius:10px;border:1px solid #d0d5dd;background:#fff;font:inherit;cursor:pointer}
#x-sh .row .go{background:#25d366;border-color:#25d366;color:#053b1b;font-weight:700}
#x-sh img{max-height:150px;max-width:100%;display:block;margin:6px auto;border-radius:10px}`;
  document.head.appendChild(st);

  function ensure() {
    if ($("x-sh")) return;
    const d = document.createElement("div");
    d.id = "x-sh";
    d.innerHTML = `<div class="b"><h3>Share with customer</h3><div id="x-sh-pic"></div>
      <label for="x-sh-num">Customer WhatsApp number (optional)</label><input id="x-sh-num" type="tel" inputmode="tel" placeholder="05X XXX XXXX">
      <div class="chk"><input type="checkbox" id="x-sh-disc" checked><label for="x-sh-disc" style="margin:0;color:#111">Include extra discount price</label></div>
      <div class="chk"><input type="checkbox" id="x-sh-photo" checked><label for="x-sh-photo" style="margin:0;color:#111">Include photo</label></div>
      <label for="x-sh-msg">Message (you can edit it)</label><textarea id="x-sh-msg" rows="8"></textarea>
      <div class="note" id="x-sh-note"></div><div class="note" id="x-sh-warn" style="color:#b42318;font-weight:600"></div>
      <div class="row"><button id="x-sh-cancel">Cancel</button><button class="go" id="x-sh-go">Send on WhatsApp</button></div></div>`;
    document.body.appendChild(d);
    d.addEventListener("click", e => { if (e.target === d) close(); });
    $("x-sh-cancel").onclick = close;
    ["x-sh-disc", "x-sh-photo"].forEach(i => { $(i).onchange = refresh; });
    $("x-sh-num").oninput = note;
    $("x-sh-go").onclick = send;
  }
  const close = () => { $("x-sh").style.display = "none"; };
  function refresh() {
    $("x-sh-msg").value = build(cur, { disc: $("x-sh-disc").checked, photo: $("x-sh-photo").checked, url: photoUrl });
    note();
  }
  function note() {
    const withNum = !!normNum($("x-sh-num").value), want = $("x-sh-photo").checked;
    let t;
    if (!photoUrl) t = "No photo found for this item, so only text will be sent.";
    else if (!want) t = "";
    else if (withNum) t = "A link to the photo is added to the message. (To attach the picture itself, leave the number empty and pick the customer in the next screen.)";
    else if (photoFile) t = "Photo ready: you will pick WhatsApp and the customer next, and the picture is attached.";
    else t = "The picture can't be attached from here, so a link to it is added to the message.";
    $("x-sh-note").textContent = t;
    const p = X.promoFor(cur);                                    // warn if the two price files disagree
    $("x-sh-warn").textContent = $("x-sh-disc").checked && p && p.orig > 0 && Math.abs(p.orig - nz(cur.retailPrice)) > 0.5
      ? `Check the price before sending: the stock file says ${money(cur.retailPrice)} but the discount file says ${money(p.orig)}.` : "";
  }
  function open(x) {
    ensure(); cur = x; photoUrl = ""; photoFile = null;
    const im = document.querySelector("#resultArea .x-ph.x-lg:not(.no) img");
    if (im && im.src && im.complete && im.naturalWidth > 0) photoUrl = X.big ? X.big(im.src) : im.src.replace(/sw=\d+&sh=\d+/, "sw=669&sh=1124");
    $("x-sh-pic").innerHTML = photoUrl ? `<img alt="" src="${esc(photoUrl)}" referrerpolicy="no-referrer">` : "";
    $("x-sh-photo").checked = !!photoUrl; $("x-sh-photo").disabled = !photoUrl;
    $("x-sh-num").value = "";
    refresh();
    $("x-sh").style.display = "flex";
    if (photoUrl && window.fetch && navigator.canShare) {          // fetch the picture NOW, so sharing it later is instant
      const mine = photoUrl;
      fetch(mine, { mode: "cors" }).then(r => r.ok ? r.blob() : Promise.reject()).then(b => {
        const f = new File([b], "item.jpg", { type: b.type || "image/jpeg" });
        if (mine === photoUrl && navigator.canShare({ files: [f] })) { photoFile = f; note(); }
      }).catch(() => { });
    }
  }
  function send() {
    const text = $("x-sh-msg").value, num = normNum($("x-sh-num").value);
    if (!num && $("x-sh-photo").checked && photoFile) {            // phone's share sheet: picture + text
      navigator.share({ files: [photoFile], text }).then(close).catch(e => { if (!e || e.name !== "AbortError") window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank"); });
      return;
    }
    window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(text), "_blank");
    close();
  }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest(".x-share");
    if (!b) return;
    const card = b.closest(".result-card");
    if (card && card.__x) open(card.__x);
  });
  window.XSHARE = { build, normNum, sizesInStock };
})();
