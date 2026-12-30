"""Make photo-index.json, the list the Camera page uses to recognise items from a picture.

Run on your computer (needs internet), in the same folder as index.html:
    pip install onnxruntime pillow numpy
    python build_photo_index.py today_stock.csv FOOTWEAR     <- one department
    python build_photo_index.py today_stock.csv ALL          <- every department (takes much longer)
Safe to stop and run again: styles already done are skipped, so run it when new items arrive.
It searches the website for each item number, because one photo is shared by all sizes of a style and is
saved under only one of their numbers. It also keeps the website's product name, which customers' screenshots show.
Then upload photo-index.json and photo-model.onnx to your GitHub repo.
"""
import base64, csv, html, io, json, os, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request
import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
OUT, MODEL, IMAGES = HERE / "photo-index.json", HERE / "photo-model.onnx", HERE / "images.csv"
MODEL_ID = "dinov2-small-q8"
MODEL_URL = "https://huggingface.co/Xenova/dinov2-small/resolve/main/onnx/model_quantized.onnx"
BASE = ("https://www.thedealoutlet.com/dw/image/v2/BGBX_PRD/on/demandware.static/-/"
        "Sites-thedealoutlet-master-catalog/default/images/")
SEARCH = "https://www.thedealoutlet.com/ae-en/search?q="
TILE = re.compile(r"<img\b[^>]*\btile-image\b[^>]*>", re.I)
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"}
SKIP_DEPTS = {"PLV", "GWP", "SERVICE MATERIAL"}
MEAN, STD, N = np.array([.485, .456, .406]), np.array([.229, .224, .225]), 224


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def search_site(item):
    """item number -> (photo address, website product name), or None"""
    page = get(SEARCH + urllib.parse.quote(item)).decode("utf-8", "replace")
    for tag in TILE.findall(page):
        src = re.search(r'\ssrc="([^"]+/images/\d+_1\.jpg)', tag)
        if src:
            alt = re.search(r'\salt="([^"]*)"', tag)
            return html.unescape(src[1]) + "?sw=669&sh=1124", html.unescape(alt[1]).strip() if alt else ""
    return None


def prepare(im):
    """IMPORTANT: same steps as prepare() in camera.js"""
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im)
    im = im.convert("RGB")
    a = np.asarray(im).astype(int)
    h, w = a.shape[:2]
    bg = np.median([a[0, 0], a[0, -1], a[-1, 0], a[-1, -1]], axis=0)
    ys, xs = np.where(np.abs(a - bg).max(axis=2) > 24)
    if len(xs) and xs.max() - xs.min() >= w * .1 and ys.max() - ys.min() >= h * .1:
        im = im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    k = N / max(im.size)
    size = (max(1, round(im.width * k)), max(1, round(im.height * k)))
    sq = Image.new("RGB", (N, N), "white")
    sq.paste(im.resize(size, Image.BICUBIC), ((N - size[0]) // 2, (N - size[1]) // 2))
    x = (np.asarray(sq) / 255 - MEAN) / STD
    return x.transpose(2, 0, 1)[None].astype(np.float32)


def fingerprint(session, im):
    out = session.run(None, {session.get_inputs()[0].name: prepare(im)})[0]
    v = out[0, 0] if out.ndim == 3 else out[0]
    v = v / (np.linalg.norm(v) or 1)
    return np.round(v / np.abs(v).max() * 127).astype(np.int8)


def load_styles(src, cat):
    rows = list(csv.reader(open(src, encoding="utf-8-sig", errors="replace", newline="")))
    h = next((i for i, r in enumerate(rows) if any(c.strip().lower() == "product id" for c in r)), None)
    if h is None:
        sys.exit("Could not find the Product ID header. Please use the daily stock CSV.")
    ix = {c.strip(): i for i, c in enumerate(rows[h])}
    styles = {}
    for r in rows[h + 1:]:
        cell = lambda n: r[ix[n]].strip() if n in ix and ix[n] < len(r) else ""
        pid, vpn, dept = cell("Product ID").lstrip("'").replace(" ", ""), cell("VPN"), cell("Department").upper()
        if not pid or not vpn or dept in SKIP_DEPTS or cell("Brand").upper() == "THE DEAL" or (cat != "ALL" and dept != cat):
            continue
        d = cell("Product Description w/o vpn")
        parts = d.split(":")
        name = (parts[2].strip() if len(parts) > 2 else "") or d
        styles.setdefault(vpn, {"brand": cell("Brand"), "name": name, "ids": set()})["ids"].add(pid)
    return styles


def save(done):
    items = [v[0] for v in done.values()]
    vec = np.stack([v[1] for v in done.values()])
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps({"model": MODEL_ID, "dim": vec.shape[1], "items": items,
                               "vec": base64.b64encode(vec.tobytes()).decode()}, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, OUT)


def main():
    if len(sys.argv) < 2:
        sys.exit("Usage: python build_photo_index.py today_stock.csv FOOTWEAR   (or ALL)")
    cat = " ".join(sys.argv[2:]).upper() or "FOOTWEAR"
    styles = load_styles(sys.argv[1], cat)
    if not styles:
        sys.exit(f"No styles found for {cat}. Check the department name.")
    if not MODEL.exists():
        print("Downloading the photo matcher (once)...")
        tmp = MODEL.with_suffix(".tmp"); tmp.write_bytes(get(MODEL_URL)); os.replace(tmp, MODEL)
    import onnxruntime
    session = onnxruntime.InferenceSession(str(MODEL), providers=["CPUExecutionProvider"])

    links = {}
    if IMAGES.exists():
        for line in IMAGES.read_text(encoding="utf-8").splitlines():
            p = line.split(",", 1)
            if len(p) == 2 and p[1].startswith("http"):
                links[p[0]] = p[1].strip()
    done = {}
    if OUT.exists():
        j = json.loads(OUT.read_text(encoding="utf-8"))
        if j.get("model") == MODEL_ID:
            v = np.frombuffer(base64.b64decode(j["vec"]), np.int8).reshape(-1, j["dim"])
            done = {it[0]: (it, v[i]) for i, it in enumerate(j["items"])}
    todo = [s for s in styles if s not in done]
    print(f"{len(styles)} styles, {len(styles) - len(todo)} already done, {len(todo)} to do")

    found = miss = errors = 0
    try:
        for n, vpn in enumerate(todo, 1):
            s, ok = styles[vpn], False
            ids = sorted(s["ids"])
            # try the website search first, then images.csv, then the plain photo address
            tries = [("search", i) for i in ids[:6]] + ([("photo", links[vpn])] if vpn in links else [])
            tries += [("photo", f"{BASE}{i}_1.jpg?sw=669&sh=1124") for i in ids[:6]]
            for kind, url in tries:
                web_name = ""
                try:
                    if kind == "search":
                        hit = search_site(url)
                        if not hit:
                            continue
                        url, web_name = hit
                    v = fingerprint(session, Image.open(io.BytesIO(get(url))))
                    done[vpn] = ([vpn, s["brand"], s["name"], ids[0], url, web_name], v)
                    ok = True
                    break
                except urllib.error.HTTPError as e:
                    if e.code != 404:
                        errors += 1; print("  website answered", e.code)
                except OSError as e:                       # no internet, or the answer was not a picture
                    errors += 1; print("  problem:", e)
                finally:
                    time.sleep(0.3)
            found, miss = found + ok, miss + (not ok)
            print(f"[{n}/{len(todo)}] {s['brand']} {vpn}: {'ok' if ok else 'no photo found'}")
            if ok and found % 25 == 0:
                save(done)
    except KeyboardInterrupt:
        print("Stopped. Run the same command again to continue.")
    if done:
        save(done)
    print(f"Finished. New {found}, no photo {miss}, website problems {errors}. Total in file: {len(done)}")


if __name__ == "__main__":
    main()
