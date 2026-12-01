#!/usr/bin/env python3
"""
fetch_images.py - builds images.csv (vpn,url) for the Styles + Photos view.

Run it on your PC (with internet), NOT in the browser.

  python fetch_images.py data.xlsx FOOTWEAR      one department only
  python fetch_images.py data.xlsx ALL           every style in the file
  python fetch_images.py data.csv  FOOTWEAR      a CSV from the store email works too

For each style (one VPN) it searches the shop website by item number, tries up to
4 item numbers, and saves the first photo it finds. It can be stopped (Ctrl+C) and run
again: styles already in images.csv are skipped.

Needs Python 3.8+. Only for .xlsx files:  pip install openpyxl
"""
import argparse
import csv
import html
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

SITE = "https://www.thedealoutlet.com"      # change if your shop site is different
SEARCH_PATH = "/ae-en/search?q="
MAX_IDS = 4            # item numbers tried per style
DELAY = 0.6            # seconds to wait after every request
SIZE_QUERY = "?sw=669&sh=1124"
USER_AGENT = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")


# ---------------------------------------------------------------------------
# 1. Finding the photo address inside a web page
# ---------------------------------------------------------------------------
def normalise(url):
    """Remove any old ?sw=..&sh=.. and make the address end with ?sw=669&sh=1124."""
    return url.split("#")[0].split("?")[0] + SIZE_QUERY


def _product_image_re(site):
    # https://<site>/dw/image/v2/.../images/<12 digits>_1.jpg   (+ optional ?query)
    return re.compile(re.escape(site) + r"/dw/image/v2/[^\"'\s<>]*?/images/(\d{12})_1\.jpg[^\"'\s<>]*",
                      re.IGNORECASE)


def _og_images(page):
    """All og:image values on the page, whatever the order of the attributes."""
    found = []
    for tag in re.finditer(r"<meta\b[^>]*>", page, re.IGNORECASE):
        t = tag.group(0)
        if not re.search(r"""(?:property|name)\s*=\s*["']og:image["']""", t, re.IGNORECASE):
            continue
        m = re.search(r"""content\s*=\s*(["'])(.*?)\1""", t, re.IGNORECASE | re.DOTALL)
        if m:
            found.append(html.unescape(m.group(2)).strip())
    return found


def extract_image_url(page, site=SITE, item_no=None):
    """
    Return the photo address (ending in ?sw=669&sh=1124) or None.
    1) the og:image meta tag, if it is a product photo (not the site logo)
    2) otherwise the first  <site>/dw/image/v2/.../images/<12 digits>_1.jpg  in the page
       (an image named after the item number we searched for is preferred)
    """
    if not page:
        return None

    for u in _og_images(page):
        if u.startswith("//"):
            u = "https:" + u
        if "/dw/image/" in u and re.search(r"\.(jpe?g|png|webp)", u, re.IGNORECASE):
            return normalise(u)

    # also look inside scripts, where slashes are often written as \/
    text = html.unescape(page.replace("\\/", "/"))
    hits = [(m.group(1), m.group(0)) for m in _product_image_re(site).finditer(text)]
    if not hits:
        return None
    if item_no:
        digits = re.sub(r"\D", "", item_no)
        for image_id, url in hits:
            if image_id == digits:
                return normalise(url)
    return normalise(hits[0][1])


# ---------------------------------------------------------------------------
# 2. Reading the stock file (xlsx or csv)
# ---------------------------------------------------------------------------
def _cell(v):
    """Cell value -> clean text. Numbers lose their .0 and get their leading zeros back (12 digits)."""
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    if isinstance(v, int):
        return str(v).zfill(12)
    return str(v).strip().lstrip("'").strip()


def _iter_rows(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in (".xlsx", ".xlsm"):
        try:
            import openpyxl
        except ImportError:
            sys.exit("To read .xlsx files please run:  pip install openpyxl")
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        for row in wb.active.iter_rows(values_only=True):
            yield [_cell(c) for c in row]
    else:
        raw = open(path, "rb").read()
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("cp1252")
        for row in csv.reader(text.splitlines()):
            yield [c.strip().lstrip("'").strip() for c in row]


def load_styles(path, department="ALL"):
    """Return {vpn: [item numbers]} (in file order) for the chosen department."""
    header = None
    col = {}
    styles = {}
    for row in _iter_rows(path):
        if header is None:
            if any(c.lower() == "product id" for c in row):      # the file may have title lines first
                header = [c.lower() for c in row]
                col = {name: i for i, name in enumerate(header)}
                for need in ("product id", "vpn", "department"):
                    if need not in col:
                        sys.exit('Column "%s" not found in the file. Columns seen: %s' % (need, ", ".join(header)))
            continue
        if not any(row):
            continue

        def get(name):
            i = col[name]
            return row[i] if i < len(row) else ""

        item, vpn, dept = get("product id"), get("vpn"), get("department")
        if not item or not vpn:
            continue
        if department.upper() != "ALL" and dept.strip().upper() != department.strip().upper():
            continue
        ids = styles.setdefault(vpn, [])
        if item not in ids:
            ids.append(item)
    if header is None:
        sys.exit('Could not find a "Product ID" header row in the file.')
    return styles


# ---------------------------------------------------------------------------
# 3. Talking to the website
# ---------------------------------------------------------------------------
def fetch_page(url):
    req = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        print("      (website answered %s)" % e.code)
    except Exception as e:                      # no internet, timeout, ...
        print("      (request failed: %s)" % e)
    return None


def find_photo(item_numbers, site):
    for item in item_numbers[:MAX_IDS]:
        page = fetch_page(site + SEARCH_PATH + urllib.parse.quote(item))
        time.sleep(DELAY)
        url = extract_image_url(page, site, item)
        if url:
            return url
    return None


def read_done(out_path):
    done = set()
    if os.path.exists(out_path):
        with open(out_path, newline="", encoding="utf-8") as f:
            for row in csv.reader(f):
                if row and row[0].strip().lower() != "vpn":
                    done.add(row[0].strip())
    return done


def main():
    ap = argparse.ArgumentParser(description="Build images.csv (vpn,url) from the shop website.")
    ap.add_argument("file", help="stock file (.xlsx or .csv)")
    ap.add_argument("department", nargs="?", default="ALL", help="department name, e.g. FOOTWEAR, or ALL")
    ap.add_argument("--out", default="images.csv", help="output file (default images.csv)")
    ap.add_argument("--site", default=SITE, help="shop address, default " + SITE)
    args = ap.parse_args()

    styles = load_styles(args.file, args.department)
    total = len(styles)
    if not total:
        sys.exit("No styles found for department %s." % args.department)
    done = read_done(args.out)
    print("%d styles to check (%d already in %s)" % (total, len(done & set(styles)), args.out))

    new_file = not os.path.exists(args.out) or os.path.getsize(args.out) == 0
    ok = missing = 0
    try:
        with open(args.out, "a", newline="", encoding="utf-8") as f:
            w = csv.writer(f, lineterminator="\n")
            if new_file:
                w.writerow(["vpn", "url"])
            for n, (vpn, ids) in enumerate(styles.items(), 1):
                tag = "[%d/%d] %s" % (n, total, vpn)
                if vpn in done:
                    print(tag + ": already have it, skipped")
                    continue
                url = find_photo(ids, args.site)
                if url:
                    w.writerow([vpn, url])
                    f.flush()
                    ok += 1
                    print(tag + ": ok")
                else:
                    missing += 1
                    print(tag + ": no photo found")
    except KeyboardInterrupt:
        print("\nStopped. Run the same command again to continue where you left off.")
    print("Done. %d new photos, %d without a photo. File: %s" % (ok, missing, args.out))


if __name__ == "__main__":
    main()
