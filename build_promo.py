"""Make promo-data.js (extra 25/30/35/45% discount info) from one or more discount Excel files.
Needs:  pip install pandas openpyxl
Run:    python build_promo.py naya_calculation.xlsx Pathfinder_Template_Deal_UAE_Sungls.xlsx Pathfinder_Template_UAE_Tumi-Nov26__1_.xlsx
List every file you want; if an item is in two files, the LATER file wins.
Understands both layouts:
  - naya layout:       Item No., Barcode, price, percentage, final price
  - Pathfinder layout: Item No., Barcode, Further Discount RSP (e.g. 0.3 = 30%), optional Original RSP
When a file has no price, the app works out "price after discount" from the stock file's retail price.
Upload the new promo-data.js next to index.html in your repo."""
import sys, re, json, pathlib
import pandas as pd

files = sys.argv[1:] or ["naya_calculation.xlsx"]

def z(v):  # digits only, no leading zeros - same rule the app uses for matching
    return "" if pd.isna(v) else re.sub(r"\D", "", str(v)).lstrip("0")

def fl(v):
    try:
        x = float(str(v).replace(",", ""))
        return None if x != x else x
    except Exception:
        return None

merged = {}
for src in files:
    df = pd.read_excel(src, dtype=str)
    cols = {str(c).strip().lower(): c for c in df.columns}
    c_item, c_bc = cols.get("item no."), cols.get("barcode")
    c_pct = cols.get("percentage") or cols.get("further discount rsp")
    c_price = cols.get("price") or cols.get("original rsp")
    c_fin = cols.get("final price")
    if not (c_item and c_bc and c_pct):
        raise SystemExit(f"{src}: needs columns Item No., Barcode and percentage / Further Discount RSP")
    n = 0
    for _, r in df.iterrows():
        pct = fl(r[c_pct])
        item, bc = z(r[c_item]), z(r[c_bc])
        if pct is None or pct <= 0 or (not item and not bc):
            continue
        if pct <= 1:
            pct *= 100                                   # 0.3 -> 30
        price = fl(r[c_price]) if c_price else None
        fin = fl(r[c_fin]) if c_fin else None
        if fin is None and price:
            fin = price * (1 - pct / 100)
        merged[(item, bc)] = [item, bc, int(round(pct)), round(price or 0, 2), round(fin or 0, 2)]
        n += 1
    print(f"{pathlib.Path(src).name}: {n} items")

rows = list(merged.values())
out = pathlib.Path(__file__).with_name("promo-data.js")
out.write_text("// Extra-discount data from: " + ", ".join(pathlib.Path(f).name for f in files) +
               "\n// row = [item no, barcode, extra discount %, price, price after discount]  (price 0 = work it out from the stock file)\n"
               "window.PROMO_ROWS=" + json.dumps(rows, separators=(",", ":")) + ";\n", encoding="utf-8")
from collections import Counter
print(f"{len(rows)} items -> {out.name} ({out.stat().st_size/1e3:.0f} KB); by percentage: {dict(sorted(Counter(r[2] for r in rows).items()))}")
